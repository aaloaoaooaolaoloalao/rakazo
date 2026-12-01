import AVFoundation
import Combine
import ImageIO
import MobileCoreServices
import Social
import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// Replaces expo-sharing's immediate handoff. The share sheet stays here: pick bots and groups,
/// add a note, upload, then dismiss. The main app opens only when there is no saved session.
class ShareIntoViewController: UIViewController {
  private var hostAppScheme: String {
    guard let scheme = Bundle.main.object(forInfoDictionaryKey: "MainTargetUrlScheme") as? String else {
      fatalError("Expo-sharing has failed to load the app scheme from Info.plist.")
    }
    return scheme
  }

  private var appGroupId: String {
    guard let group = Bundle.main.object(forInfoDictionaryKey: "AppGroupId") as? String else {
      fatalError("Expo-sharing has failed to load the app group ID from Info.plist.")
    }
    return group
  }

  private let model = ShareComposerModel()

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = UIColor(white: 0.08, alpha: 1)
    let root = ShareComposerView(
      model: model,
      title: (Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String) ?? "SparkAI",
      onClose: { [weak self] in self?.finish() },
      onOpenApp: { [weak self] in self?.openParentApp() },
      onSent: { [weak self] in self?.finish() }
    )
    let host = UIHostingController(rootView: root)
    host.view.backgroundColor = .clear
    addChild(host)
    host.view.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(host.view)
    NSLayoutConstraint.activate([
      host.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      host.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
      host.view.topAnchor.constraint(equalTo: view.topAnchor),
      host.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
    ])
    host.didMove(toParent: self)
    let group = appGroupId
    Task {
      let items = (extensionContext?.inputItems as? [NSExtensionItem]) ?? []
      let payload = await Task.detached(priority: .userInitiated) {
        await ShareIntake(appGroupId: group).process(items)
      }.value
      await MainActor.run { model.load(payload: payload, appGroupId: group) }
    }
  }

  private func finish() {
    extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
  }

  private func openParentApp() {
    guard let defaults = UserDefaults(suiteName: appGroupId),
      let encoded = try? JSONEncoder().encode(model.payload),
      let url = URL(string: "\(hostAppScheme)://expo-sharing")
    else { return }
    defaults.set(encoded, forKey: SHARE_INTO_DEFAULTS_KEY)
    var responder: UIResponder? = self
    while let current = responder {
      if let application = current as? UIApplication {
        application.open(url, options: [:], completionHandler: nil)
        break
      }
      responder = current.next
    }
    finish()
  }
}

// MARK: - Intake (same staging as expo-sharing, without opening the app)

private struct ShareIntake {
  let appGroupId: String

  func process(_ items: [NSExtensionItem]) async -> [SharePayload] {
    var results: [SharePayload] = []
    ShareIntoFileStore(appGroupId: appGroupId)?.removeStaleFiles()
    for item in items {
      for provider in item.attachments ?? [] {
        if let payload = await parse(provider) { results.append(payload) }
      }
    }
    return results
  }

  private func parse(_ provider: NSItemProvider) async -> SharePayload? {
    if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier),
      !provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier)
    {
      return await load(provider, UTType.url.identifier) { item in
        guard let url = item as? URL else { return nil }
        return SharePayload(type: .url, value: url.absoluteString, mimeType: "text/html", metadata: nil)
      }
    }
    if provider.hasItemConformingToTypeIdentifier(UTType.image.identifier) {
      return await file(provider, type: .image, utType: .image)
    }
    if provider.hasItemConformingToTypeIdentifier(UTType.movie.identifier) {
      return await file(provider, type: .video, utType: .movie)
    }
    if provider.hasItemConformingToTypeIdentifier(UTType.audio.identifier) {
      return await file(provider, type: .audio, utType: .audio)
    }
    if provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier)
      || provider.hasItemConformingToTypeIdentifier(UTType.pdf.identifier)
    {
      return await file(provider, type: .file, utType: .data)
    }
    if provider.hasItemConformingToTypeIdentifier(UTType.text.identifier) {
      return await load(provider, UTType.text.identifier) { item in
        guard let text = item as? String else { return nil }
        return SharePayload(type: .text, value: text, mimeType: "text/plain", metadata: nil)
      }
    }
    return nil
  }

  private func load(
    _ provider: NSItemProvider, _ type: String, map: @escaping (NSSecureCoding?) -> SharePayload?
  ) async -> SharePayload? {
    await withCheckedContinuation { continuation in
      provider.loadItem(forTypeIdentifier: type, options: nil) { item, _ in
        continuation.resume(returning: map(item))
      }
    }
  }

  private func file(_ provider: NSItemProvider, type: ShareType, utType: UTType) async -> SharePayload? {
    let identifier = provider.registeredTypeIdentifiers.first {
      UTType($0)?.conforms(to: utType) ?? false
    } ?? utType.identifier
    return await load(provider, identifier) { item in
      if let url = item as? URL { return self.copy(url: url, type: type) }
      if let data = item as? Data {
        let name = UUID().uuidString + "." + (UTType(identifier)?.preferredFilenameExtension ?? "bin")
        return self.write(data, name: name, type: type, mime: UTType(identifier)?.preferredMIMEType)
      }
      if type == .image, let image = item as? UIImage, let data = image.pngData() {
        return self.write(data, name: UUID().uuidString + ".png", type: .image, mime: "image/png")
      }
      return nil
    }
  }

  private func copy(url: URL, type: ShareType) -> SharePayload? {
    let name = url.lastPathComponent.isEmpty ? UUID().uuidString : url.lastPathComponent
    guard let destination = try? ShareIntoFileStore(appGroupId: appGroupId)?.makeDestination(fileName: name) else {
      return nil
    }
    do { try FileManager.default.copyItem(at: url, to: destination) } catch {
      try? FileManager.default.removeItem(at: destination.deletingLastPathComponent())
      return nil
    }
    let size = try? FileManager.default.attributesOfItem(atPath: destination.path)[.size] as? Int
    let mime = UTType(filenameExtension: destination.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
    return SharePayload(
      type: type, value: destination.absoluteString, mimeType: mime,
      metadata: ShareMetadata(originalName: name, size: size))
  }

  private func write(_ data: Data, name: String, type: ShareType, mime: String?) -> SharePayload? {
    guard let destination = try? ShareIntoFileStore(appGroupId: appGroupId)?.makeDestination(fileName: name) else {
      return nil
    }
    do { try data.write(to: destination) } catch {
      try? FileManager.default.removeItem(at: destination.deletingLastPathComponent())
      return nil
    }
    return SharePayload(
      type: type, value: destination.absoluteString, mimeType: mime ?? "application/octet-stream",
      metadata: ShareMetadata(originalName: name, size: data.count))
  }
}

// MARK: - Model

struct ShareComposerTarget: Codable, Hashable {
  var kind: String
  var id: String
  var name: String
  /// How the app draws this agent. Older files and groups have neither.
  var shape: String?
  var color: String?
  var key: String { "\(kind):\(id)" }
}

struct ShareComposerSession: Codable {
  var apiBase: String
  var token: String
  var spaceId: String?
  var userId: String
  var targets: [ShareComposerTarget]
}

@MainActor
final class ShareComposerModel: ObservableObject {
  @Published var payload: [SharePayload] = []
  @Published var session: ShareComposerSession?
  @Published var selected: [ShareComposerTarget] = []
  @Published var query = ""
  @Published var note = ""
  @Published var phase: ShareSendPhase = .idle
  @Published var progress: Double = 0
  @Published var status = ""
  @Published var error: String?
  @Published var ready = false

  var matches: [ShareComposerTarget] {
    let chosen = Set(selected.map(\.key))
    let pool = (session?.targets ?? []).filter { !chosen.contains($0.key) }
    let needle = query.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !needle.isEmpty else { return Array(pool.prefix(8)) }
    return pool.filter { $0.name.localizedCaseInsensitiveContains(needle) }
  }

  var sharedText: String {
    payload.filter { $0.type == .text || $0.type == .url }.map(\.value).joined(separator: "\n")
  }

  var files: [SharePayload] { payload.filter { $0.type != .text && $0.type != .url } }

  func load(payload: [SharePayload], appGroupId: String) {
    self.payload = payload
    defer { ready = true }
    guard let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupId) else {
      return
    }
    let url = container.appendingPathComponent("share-composer.json")
    guard let data = try? Data(contentsOf: url),
      let saved = try? JSONDecoder().decode(ShareComposerSession.self, from: data),
      !saved.token.isEmpty
    else { return }
    session = saved
  }

  func toggle(_ target: ShareComposerTarget) {
    if let index = selected.firstIndex(of: target) { selected.remove(at: index) }
    else { selected.append(target) }
    query = ""
  }

  func send() {
    guard phase == .idle || phase == .failed, let session, !selected.isEmpty else { return }
    let text = [sharedText, note].map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
      .filter { !$0.isEmpty }.joined(separator: "\n")
    guard !text.isEmpty || !files.isEmpty else {
      error = "Add a note or share a file."
      return
    }
    phase = .sending
    error = nil
    progress = 0
    let targets = selected
    let files = files
    Task {
      do {
        // The encoding and upload run off the main thread so the sheet keeps responding.
        try await Task.detached { [weak self] in
          try await ShareSendClient(session: session).deliver(
            text: text, files: files, targets: targets
          ) { fraction, label in
            Task { @MainActor in
              self?.progress = fraction
              self?.status = label
            }
          }
        }.value
        phase = .sent
      } catch {
        phase = .failed
        self.error = error.localizedDescription
      }
    }
  }
}

enum ShareSendPhase { case idle, sending, sent, failed }

// MARK: - Send

struct ShareSendClient {
  let session: ShareComposerSession
  private let maxBytes = 20_000_000

  func deliver(
    text: String, files: [SharePayload], targets: [ShareComposerTarget],
    progress: @escaping (Double, String) -> Void
  ) async throws {
    let steps = max(1, targets.count * max(1, files.count))
    var done = 0
    for target in targets {
      var artifactIds: [String] = []
      for file in files {
        done += 1
        let label = file.metadata?.originalName ?? "file"
        progress(Double(done - 1) / Double(steps), label)
        let id = try await upload(file, target: target) { sent in
          let base = Double(done - 1) / Double(steps)
          progress(base + sent / Double(steps), label)
        }
        artifactIds.append(id)
      }
      if files.isEmpty { done += 1 }
      progress(Double(done) / Double(steps), target.name)
      try await send(text: text, artifactIds: artifactIds, target: target, image: files.contains { $0.type == .image })
    }
    progress(1, "")
  }

  private func upload(
    _ file: SharePayload, target: ShareComposerTarget, sent: @escaping (Double) -> Void
  ) async throws -> String {
    guard let url = URL(string: file.value),
      let size = (try? FileManager.default.attributesOfItem(atPath: url.path))?[.size] as? Int
    else {
      throw ShareSendError("Could not read the shared file.")
    }
    if size > maxBytes { throw ShareSendError("That file is too large to share.") }
    var fields: [String: Any] = [
      "name": file.metadata?.originalName ?? url.lastPathComponent,
      "mimeType": file.mimeType,
      "clientNonce": UUID().uuidString,
    ]
    if target.kind == "group" { fields["groupId"] = target.id } else { fields["botId"] = target.id }
    // The request body is built on disk in small pieces. A share extension has little memory,
    // and the file would otherwise be held in memory several times over while encoding it.
    let body = try Self.writeBody(fields: fields, file: url)
    defer { try? FileManager.default.removeItem(at: body) }
    let artifact: ArtifactCreated = try await rpc("artifacts/create", bodyFile: body, sent: sent)
    return artifact.id
  }

  private static func writeBody(fields: [String: Any], file: URL) throws -> URL {
    let body = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".json")
    guard FileManager.default.createFile(atPath: body.path, contents: nil) else {
      throw ShareSendError("Could not prepare the file.")
    }
    let out = try FileHandle(forWritingTo: body)
    let input = try FileHandle(forReadingFrom: file)
    defer {
      try? out.close()
      try? input.close()
    }
    let head = try JSONSerialization.data(withJSONObject: fields)
    // `head` ends with "}": reopen the object and add the file as its last field.
    try out.write(contentsOf: Data("{\"json\":".utf8))
    try out.write(contentsOf: head.dropLast())
    try out.write(contentsOf: Data(",\"contentBase64\":\"".utf8))
    // A multiple of three bytes keeps every piece's base64 free of padding until the last one.
    while let chunk = try input.read(upToCount: 3 * 87_381), !chunk.isEmpty {
      try out.write(contentsOf: chunk.base64EncodedData())
    }
    try out.write(contentsOf: Data("\"}}".utf8))
    return body
  }

  private func send(text: String, artifactIds: [String], target: ShareComposerTarget, image: Bool) async throws {
    var body: [String: Any] = ["clientNonce": UUID().uuidString]
    if target.kind == "group" { body["groupId"] = target.id } else { body["botId"] = target.id }
    if !text.isEmpty { body["text"] = text }
    if !artifactIds.isEmpty { body["artifactIds"] = artifactIds }
    if image { body["imageHandling"] = "confirm" }
    let _: SentMessage = try await rpc("threads/send", body, sent: { _ in })
  }

  private func rpc<T: Decodable>(
    _ procedure: String, _ input: [String: Any] = [:], bodyFile: URL? = nil,
    sent: @escaping (Double) -> Void
  ) async throws -> T {
    guard let url = URL(string: "\(session.apiBase)/rpc/\(procedure)") else {
      throw ShareSendError("The server address is missing.")
    }
    var request = URLRequest(url: url, timeoutInterval: 120)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "content-type")
    request.setValue("rakazo://", forHTTPHeaderField: "origin")
    request.setValue("Bearer \(session.token)", forHTTPHeaderField: "authorization")
    if let spaceId = session.spaceId, !spaceId.isEmpty {
      request.setValue(spaceId, forHTTPHeaderField: "x-rakazo-space-id")
    }
    let box = ShareUploadProgress(sent)
    let transport = URLSession(configuration: .ephemeral, delegate: box, delegateQueue: nil)
    defer { transport.finishTasksAndInvalidate() }
    let (data, response): (Data, URLResponse)
    if let bodyFile {
      (data, response) = try await transport.upload(for: request, fromFile: bodyFile)
    } else {
      request.httpBody = try JSONSerialization.data(withJSONObject: ["json": input])
      (data, response) = try await transport.data(for: request)
    }
    let status = (response as? HTTPURLResponse)?.statusCode ?? 0
    guard (200..<300).contains(status) else {
      throw ShareSendError(status == 401 ? "Sign in again in the app." : "Could not send.")
    }
    return try JSONDecoder().decode(Envelope<T>.self, from: data).json
  }
}

private struct Envelope<T: Decodable>: Decodable { let json: T }
private struct ArtifactCreated: Decodable { let id: String }
private struct SentMessage: Decodable { let runId: String }
private struct ShareSendError: LocalizedError {
  let message: String
  init(_ message: String) { self.message = message }
  var errorDescription: String? { message }
}

private final class ShareUploadProgress: NSObject, URLSessionTaskDelegate {
  let report: (Double) -> Void
  init(_ report: @escaping (Double) -> Void) { self.report = report }
  func urlSession(
    _ session: URLSession, task: URLSessionTask, didSendBodyData bytesSent: Int64,
    totalBytesSent: Int64, totalBytesExpectedToSend: Int64
  ) {
    guard totalBytesExpectedToSend > 0 else { return }
    report(Double(totalBytesSent) / Double(totalBytesExpectedToSend))
  }
}

// MARK: - UI

private enum ShareSheetColor {
  static let background = Color(white: 0.07)
  static let card = Color(white: 0.12)
  static let field = Color(white: 0.16)
  static let stroke = Color(white: 0.28)
  static let ink = Color.white
  static let muted = Color(white: 0.62)
  static let chip = Color(white: 0.22)
}

private struct ShareFrame: ViewModifier {
  let radius: CGFloat
  let fill: Color
  func body(content: Content) -> some View {
    content
      .background(fill, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
      .overlay(
        RoundedRectangle(cornerRadius: radius, style: .continuous)
          .stroke(ShareSheetColor.stroke, lineWidth: 1))
  }
}

extension View {
  fileprivate func shareFrame(radius: CGFloat = 20, fill: Color = ShareSheetColor.field) -> some View {
    modifier(ShareFrame(radius: radius, fill: fill))
  }
}

private struct ShareBottomAnchor: ViewModifier {
  func body(content: Content) -> some View {
    if #available(iOS 17.0, *) { content.defaultScrollAnchor(.bottom) } else { content }
  }
}

struct ShareComposerView: View {
  @ObservedObject var model: ShareComposerModel
  let title: String
  let onClose: () -> Void
  let onOpenApp: () -> Void
  let onSent: () -> Void
  @FocusState private var toFocused: Bool

  var body: some View {
    VStack(spacing: 0) {
      header
      if !model.ready {
        Spacer()
        ProgressView().tint(ShareSheetColor.ink)
        Spacer()
      } else if model.session == nil {
        fallback
      } else {
        toField
        ZStack(alignment: .top) {
          conversation
          if toFocused && !model.matches.isEmpty { suggestions }
        }
        status
        composer
      }
    }
    .background(ShareSheetColor.background)
    .onAppear { toFocused = true }
    .task(id: model.phase) {
      guard model.phase == .sent else { return }
      try? await Task.sleep(nanoseconds: 700_000_000)
      onSent()
    }
  }

  private var header: some View {
    ZStack {
      Text(title).font(.headline).foregroundStyle(ShareSheetColor.ink)
      HStack {
        Spacer()
        Button(action: onClose) {
          Image(systemName: "xmark").font(.body.weight(.semibold))
            .frame(width: 34, height: 34)
            .background(ShareSheetColor.chip, in: Circle())
            .overlay(Circle().stroke(ShareSheetColor.stroke, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .foregroundStyle(ShareSheetColor.ink)
        .accessibilityLabel("Close")
      }
    }
    .padding(.horizontal, 16)
    .padding(.top, 14)
    .padding(.bottom, 10)
  }

  private var toField: some View {
    HStack(alignment: .center, spacing: 10) {
      Text("To:").foregroundStyle(ShareSheetColor.muted)
      ScrollView(.horizontal, showsIndicators: false) {
        HStack(spacing: 6) {
          ForEach(model.selected, id: \.key) { target in
            Button { model.toggle(target) } label: {
              HStack(spacing: 6) {
                ShareAgentAvatar(target: target, size: 22)
                Text(target.name).lineLimit(1)
                Image(systemName: "xmark").font(.caption2.weight(.bold))
                  .foregroundStyle(ShareSheetColor.muted)
              }
              .padding(.leading, 5)
              .padding(.trailing, 9)
              .padding(.vertical, 4)
              .background(ShareSheetColor.chip, in: Capsule())
              .overlay(Capsule().stroke(ShareSheetColor.stroke, lineWidth: 1))
            }
            .buttonStyle(.plain)
            .foregroundStyle(ShareSheetColor.ink)
          }
          TextField("Search agents", text: $model.query)
            .focused($toFocused)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .foregroundStyle(ShareSheetColor.ink)
            .frame(minWidth: 110)
        }
      }
    }
    .padding(.horizontal, 14)
    .padding(.vertical, 10)
    .shareFrame(radius: 22)
    .padding(.horizontal, 12)
  }

  /// The agents to pick from, as a menu under the field that filters while you type.
  private var suggestions: some View {
    ScrollView {
      VStack(spacing: 0) {
        ForEach(Array(model.matches.enumerated()), id: \.element.key) { index, target in
          Button { model.toggle(target) } label: {
            HStack(spacing: 12) {
              ShareAgentAvatar(target: target, size: 34)
              Text(target.name).lineLimit(1)
              Spacer()
              if target.kind == "group" {
                Text("Group").font(.caption).foregroundStyle(ShareSheetColor.muted)
              }
            }
            .foregroundStyle(ShareSheetColor.ink)
            .padding(.horizontal, 14)
            .padding(.vertical, 9)
            .contentShape(Rectangle())
          }
          .buttonStyle(.plain)
          if index < model.matches.count - 1 {
            Divider().overlay(ShareSheetColor.stroke).padding(.leading, 60)
          }
        }
      }
    }
    .frame(maxHeight: 280)
    .fixedSize(horizontal: false, vertical: true)
    .shareFrame(radius: 20, fill: ShareSheetColor.card)
    .shadow(color: .black.opacity(0.5), radius: 18, y: 8)
    .padding(.horizontal, 12)
    .padding(.top, 8)
  }

  /// What will be sent, drawn like a message of yours in a chat.
  private var conversation: some View {
    ScrollView {
      VStack(alignment: .trailing, spacing: 8) {
        ForEach(Array(model.payload.enumerated()), id: \.offset) { _, item in
          SharePreviewBubble(item: item)
        }
        if !model.note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
          Text(model.note)
            .foregroundStyle(ShareSheetColor.ink)
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .shareFrame(radius: 20, fill: ShareSheetColor.chip)
            .frame(maxWidth: 300, alignment: .trailing)
        }
      }
      .frame(maxWidth: .infinity, alignment: .trailing)
      .padding(.horizontal, 16)
      .padding(.vertical, 16)
    }
    .modifier(ShareBottomAnchor())
  }

  @ViewBuilder
  private var status: some View {
    if model.phase == .sending || model.phase == .sent || model.error != nil {
      VStack(alignment: .leading, spacing: 8) {
        if model.phase == .sent {
          Label("Sent", systemImage: "checkmark.circle.fill")
            .font(.body.weight(.semibold))
            .foregroundStyle(ShareSheetColor.ink)
            .frame(maxWidth: .infinity)
        } else if model.phase == .sending {
          HStack {
            Text(model.status.isEmpty ? "Sending" : model.status)
              .lineLimit(1)
              .truncationMode(.middle)
            Spacer()
            Text("\(Int(model.progress * 100))%").monospacedDigit()
          }
          .font(.footnote)
          .foregroundStyle(ShareSheetColor.muted)
          ProgressView(value: model.progress).tint(ShareSheetColor.ink)
        }
        if let error = model.error {
          Text(error).font(.footnote).foregroundStyle(.red)
        }
      }
      .padding(14)
      .shareFrame(radius: 18, fill: ShareSheetColor.card)
      .padding(.horizontal, 12)
      .padding(.bottom, 8)
    }
  }

  private var composer: some View {
    HStack(alignment: .bottom, spacing: 10) {
      TextField("Add a note", text: $model.note, axis: .vertical)
        .lineLimit(1...4)
        .foregroundStyle(ShareSheetColor.ink)
        .padding(.vertical, 8)
      Button { model.send() } label: {
        Image(systemName: "arrow.up")
          .font(.body.weight(.bold))
          .frame(width: 36, height: 36)
          .background(model.selected.isEmpty ? ShareSheetColor.chip : Color.white, in: Circle())
          .foregroundStyle(model.selected.isEmpty ? ShareSheetColor.muted : Color.black)
      }
      .buttonStyle(.plain)
      .disabled(model.selected.isEmpty || model.phase == .sending || model.phase == .sent)
      .accessibilityLabel("Send")
    }
    .padding(.leading, 16)
    .padding(.trailing, 8)
    .padding(.vertical, 6)
    .shareFrame(radius: 26)
    .padding(.horizontal, 12)
    .padding(.bottom, 12)
  }

  private var fallback: some View {
    VStack(spacing: 16) {
      Spacer()
      Text("Open the app once so this sheet can see your agents.")
        .multilineTextAlignment(.center)
        .foregroundStyle(ShareSheetColor.muted)
        .padding(.horizontal, 24)
      Button("Open app", action: onOpenApp)
        .buttonStyle(.borderedProminent)
        .tint(.white)
        .foregroundStyle(.black)
      Spacer()
    }
  }
}

// MARK: - Preview of what is shared

private struct SharePreviewBubble: View {
  let item: SharePayload
  @State private var thumbnail: UIImage?

  var body: some View {
    content
      .padding(item.type == .image && thumbnail != nil ? 4 : 12)
      .shareFrame(radius: 22, fill: ShareSheetColor.chip)
      .frame(maxWidth: 300, alignment: .trailing)
      .task {
        guard item.type == .image, let url = URL(string: item.value) else { return }
        thumbnail = await Task.detached { ShareThumbnail.load(url) }.value
      }
  }

  @ViewBuilder
  private var content: some View {
    switch item.type {
    case .image:
      if let thumbnail {
        Image(uiImage: thumbnail)
          .resizable()
          .scaledToFit()
          .frame(maxHeight: 240)
          .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
      } else {
        fileRow(symbol: "photo")
      }
    case .url:
      let url = URL(string: item.value)
      HStack(spacing: 12) {
        Image(systemName: "link")
          .frame(width: 40, height: 40)
          .background(ShareSheetColor.field, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
        VStack(alignment: .leading, spacing: 2) {
          Text(url?.host ?? item.value).font(.subheadline.weight(.semibold)).lineLimit(1)
          Text(item.value).font(.caption).foregroundStyle(ShareSheetColor.muted).lineLimit(2)
        }
      }
      .foregroundStyle(ShareSheetColor.ink)
    case .text:
      Text(item.value).foregroundStyle(ShareSheetColor.ink).lineLimit(8)
    case .video: fileRow(symbol: "video")
    case .audio: fileRow(symbol: "waveform")
    default: fileRow(symbol: "doc")
    }
  }

  private func fileRow(symbol: String) -> some View {
    HStack(spacing: 12) {
      Image(systemName: symbol)
        .font(.title3)
        .frame(width: 40, height: 40)
        .background(ShareSheetColor.field, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
      VStack(alignment: .leading, spacing: 2) {
        Text(item.metadata?.originalName ?? "File").font(.subheadline.weight(.semibold)).lineLimit(1)
          .truncationMode(.middle)
        if let size = item.metadata?.size {
          Text(ByteCountFormatter.string(fromByteCount: Int64(size), countStyle: .file))
            .font(.caption).foregroundStyle(ShareSheetColor.muted)
        }
      }
    }
    .foregroundStyle(ShareSheetColor.ink)
  }
}

/// A small copy of a photo, so a large one is never decoded in full inside the extension.
private enum ShareThumbnail {
  static func load(_ url: URL) -> UIImage? {
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
    let options: [CFString: Any] = [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceThumbnailMaxPixelSize: 900,
    ]
    guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
    return UIImage(cgImage: image)
  }
}

// MARK: - Agent avatars (the halftone characters the app draws)

private struct ShareAgentAvatar: View {
  let target: ShareComposerTarget
  let size: CGFloat

  var body: some View {
    if target.kind == "group" {
      Image(systemName: "person.2.fill")
        .font(.system(size: size * 0.45))
        .foregroundStyle(ShareSheetColor.ink)
        .frame(width: size, height: size)
        .background(ShareSheetColor.chip, in: Circle())
        .overlay(Circle().stroke(ShareSheetColor.stroke, lineWidth: 1))
    } else {
      ShareHalftone(
        shape: target.shape ?? "blob",
        tint: Color(shareHex: target.color ?? "") ?? .white,
        size: size)
    }
  }
}

private extension Color {
  init?(shareHex: String) {
    let digits = shareHex.trimmingCharacters(in: CharacterSet(charactersIn: "#"))
    guard digits.count == 6, let value = UInt32(digits, radix: 16) else { return nil }
    self.init(
      red: Double((value >> 16) & 255) / 255, green: Double((value >> 8) & 255) / 255,
      blue: Double(value & 255) / 255)
  }
}

/// One still frame of the halftone character: dots lit like a ball, with hollow eyes.
private struct ShareHalftone: View {
  let shape: String
  let tint: Color
  let size: CGFloat

  var body: some View {
    Canvas { context, _ in
      let cells = size < 18 ? 7 : size < 28 ? 9 : 13
      let eyeColumns = cells == 7 ? [2, 4] : cells == 9 ? [3, 6] : [4, 8]
      let eyeRows = cells == 13 ? [4, 5, 6] : cells == 9 ? [3, 4] : [2, 3]
      let step = size / CGFloat(cells)
      let outline = ShareCharacterShape(kind: shape).path(in: CGRect(x: 0, y: 0, width: size, height: size))
      let half = size / 2
      let lx = sin(-0.7) * 0.8, ly = 0.55, lz = cos(-0.7) * 0.5 + 0.6
      let ll = (lx * lx + ly * ly + lz * lz).squareRoot()
      for row in 0..<cells {
        for column in 0..<cells {
          let point = CGPoint(x: (CGFloat(column) + 0.5) * step, y: (CGFloat(row) + 0.5) * step)
          guard outline.contains(point) else { continue }
          if eyeColumns.contains(column) && eyeRows.contains(row) { continue }
          let u = (point.x - half) / half, v = (half - point.y) / half
          let z = max(0.2, 1 - u * u - v * v).squareRoot()
          let length = (u * u + v * v + z * z).squareRoot()
          let shade = 0.3 + 0.7 * max(0, (u * lx + v * ly + z * lz) / (length * ll))
          let radius = step * 0.42 * (0.55 + 0.45 * shade)
          let ink = cells < 13 ? 0.4 + 0.4 * shade : 0.2 + 0.4 * min(1, shade / 0.7)
          let tinted = shade > 0.6 ? (shade - 0.6) / 0.4 : 0
          let dot = Path(ellipseIn: CGRect(x: point.x - radius, y: point.y - radius, width: radius * 2, height: radius * 2))
          context.fill(dot, with: .color(Color.white.opacity(ink)))
          if tinted > 0 { context.fill(dot, with: .color(tint.opacity(tinted))) }
        }
      }
    }
    .frame(width: size, height: size)
    .accessibilityHidden(true)
  }
}

/// The character silhouettes, ported from the earlier iOS app.
private extension Path {
  /// Merges two outlines. Older systems lack the boolean union, so the parts are layered instead.
  func shareUnion(_ other: Path) -> Path {
    if #available(iOS 17.0, *) { return union(other) }
    var combined = self
    combined.addPath(other)
    return combined
  }
}

private struct ShareCharacterShape: Shape {
    let kind: String

    init(kind: String) { self.kind = kind }

    func path(in r: CGRect) -> Path {
        let w = r.width, h = r.height
        switch kind {
        case "pebble":
            return Path(ellipseIn: r.insetBy(dx: 0, dy: h * 0.1))
        case "squircle":
            return Path(roundedRect: r.insetBy(dx: w * 0.04, dy: h * 0.04), cornerRadius: w * 0.3, style: .continuous)
        case "tablet":
            return Path(roundedRect: r.insetBy(dx: w * 0.14, dy: 0), cornerRadius: w * 0.22, style: .continuous)
        case "wedge":
            var p = Path()
            p.move(to: CGPoint(x: w * 0.5, y: h * 0.04))
            p.addQuadCurve(to: CGPoint(x: w * 0.98, y: h * 0.86), control: CGPoint(x: w * 0.9, y: h * 0.4))
            p.addQuadCurve(to: CGPoint(x: w * 0.02, y: h * 0.86), control: CGPoint(x: w * 0.5, y: h * 1.04))
            p.addQuadCurve(to: CGPoint(x: w * 0.5, y: h * 0.04), control: CGPoint(x: w * 0.1, y: h * 0.4))
            return p
        case "hex":
            var p = Path()
            for i in 0..<6 {
                let a = Double(i) * .pi / 3 - .pi / 2
                let pt = CGPoint(x: w / 2 + cos(a) * w * 0.49, y: h / 2 + sin(a) * h * 0.49)
                i == 0 ? p.move(to: pt) : p.addLine(to: pt)
            }
            p.closeSubpath()
            return p.strokedPath(.init(lineWidth: w * 0.08, lineJoin: .round)).shareUnion(p)
        case "cloud":
            var p = Path()
            p.addEllipse(in: CGRect(x: 0, y: h * 0.3, width: w * 0.55, height: h * 0.55))
            p.addEllipse(in: CGRect(x: w * 0.45, y: h * 0.3, width: w * 0.55, height: h * 0.55))
            p.addEllipse(in: CGRect(x: w * 0.18, y: h * 0.08, width: w * 0.64, height: h * 0.64))
            p.addRoundedRect(in: CGRect(x: w * 0.1, y: h * 0.5, width: w * 0.8, height: h * 0.35), cornerSize: CGSize(width: w * 0.15, height: w * 0.15))
            return p
        case "star":
            var p = Path()
            for i in 0..<10 {
                let a = Double(i) * .pi / 5 - .pi / 2
                let radius = i.isMultiple(of: 2) ? 0.46 : 0.26
                let pt = CGPoint(x: w / 2 + cos(a) * w * radius, y: h * 0.54 + sin(a) * h * radius)
                i == 0 ? p.move(to: pt) : p.addLine(to: pt)
            }
            p.closeSubpath()
            return p.strokedPath(.init(lineWidth: w * 0.08, lineJoin: .round)).shareUnion(p)
        case "heart":
            var tip = Path()
            tip.move(to: CGPoint(x: w * 0.05, y: h * 0.44))
            tip.addLine(to: CGPoint(x: w * 0.95, y: h * 0.44))
            tip.addLine(to: CGPoint(x: w * 0.5, y: h * 0.94))
            tip.closeSubpath()
            return Self.merged([
                Path(ellipseIn: CGRect(x: w * 0.04, y: h * 0.1, width: w * 0.5, height: h * 0.5)),
                Path(ellipseIn: CGRect(x: w * 0.46, y: h * 0.1, width: w * 0.5, height: h * 0.5)),
                tip.strokedPath(.init(lineWidth: w * 0.06, lineJoin: .round)).shareUnion(tip),
            ])
        case "diamond":
            var p = Path()
            p.move(to: CGPoint(x: w * 0.5, y: h * 0.04))
            p.addLine(to: CGPoint(x: w * 0.96, y: h * 0.5))
            p.addLine(to: CGPoint(x: w * 0.5, y: h * 0.96))
            p.addLine(to: CGPoint(x: w * 0.04, y: h * 0.5))
            p.closeSubpath()
            return p.strokedPath(.init(lineWidth: w * 0.06, lineJoin: .round)).shareUnion(p)
        case "flower":
            let petals = (0..<5).map { i -> Path in
                let a = Double(i) * 2 * .pi / 5 - .pi / 2
                let c = CGPoint(x: w / 2 + cos(a) * w * 0.25, y: h / 2 + sin(a) * h * 0.25)
                return Path(ellipseIn: CGRect(x: c.x - w * 0.23, y: c.y - h * 0.23, width: w * 0.46, height: h * 0.46))
            }
            return Self.merged(petals + [Path(ellipseIn: r.insetBy(dx: w * 0.24, dy: h * 0.24))])
        case "ghost":
            let feet = [0.25, 0.5, 0.75].map { x in
                Path(ellipseIn: CGRect(x: w * (x - 0.13), y: h * 0.72, width: w * 0.26, height: h * 0.24))
            }
            return Self.merged([
                Path(ellipseIn: CGRect(x: w * 0.12, y: h * 0.04, width: w * 0.76, height: h * 0.76)),
                Path(CGRect(x: w * 0.12, y: h * 0.42, width: w * 0.76, height: h * 0.42)),
            ] + feet)
        case "pill":
            return Path(roundedRect: CGRect(x: w * 0.02, y: h * 0.24, width: w * 0.96, height: h * 0.52), cornerRadius: h * 0.26, style: .continuous)
        case "teardrop":
            var p = Path()
            p.move(to: CGPoint(x: w * 0.5, y: 0))
            p.addCurve(to: CGPoint(x: w * 0.94, y: h * 0.62), control1: CGPoint(x: w * 0.62, y: h * 0.2), control2: CGPoint(x: w * 0.94, y: h * 0.38))
            p.addArc(center: CGPoint(x: w * 0.5, y: h * 0.62), radius: w * 0.44, startAngle: .degrees(0), endAngle: .degrees(180), clockwise: false)
            p.addCurve(to: CGPoint(x: w * 0.5, y: 0), control1: CGPoint(x: w * 0.06, y: h * 0.38), control2: CGPoint(x: w * 0.38, y: h * 0.2))
            return p
        default: // blob
            var p = Path()
            let c = CGPoint(x: w / 2, y: h / 2)
            let steps = 64
            for i in 0...steps {
                let a = Double(i) / Double(steps) * 2 * .pi
                let rr = 0.46 + 0.035 * sin(a * 3 + 0.6)
                let pt = CGPoint(x: c.x + cos(a) * w * rr, y: c.y + sin(a) * h * rr)
                i == 0 ? p.move(to: pt) : p.addLine(to: pt)
            }
            p.closeSubpath()
            return p
        }
    }

    /// Boolean union, so overlapping parts never cancel out under the nonzero fill rule.
    private static func merged(_ parts: [Path]) -> Path {
        parts.dropFirst().reduce(parts[0]) { $0.shareUnion($1) }
    }
}

