import AVFoundation
import Combine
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
  static let field = Color(white: 0.16)
  static let ink = Color.white
  static let muted = Color(white: 0.62)
  static let chip = Color(white: 0.22)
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
        matches
        Spacer(minLength: 0)
        attachment
        composer
      }
    }
    .background(ShareSheetColor.background)
    .onAppear { toFocused = true }
    .task(id: model.phase) {
      guard model.phase == .sent else { return }
      try? await Task.sleep(nanoseconds: 600_000_000)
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
            .frame(width: 32, height: 32)
            .background(ShareSheetColor.chip, in: Circle())
        }
        .buttonStyle(.plain)
        .foregroundStyle(ShareSheetColor.ink)
        .accessibilityLabel("Close")
      }
    }
    .padding(.horizontal, 16)
    .padding(.top, 14)
    .padding(.bottom, 8)
  }

  private var toField: some View {
    HStack(alignment: .center, spacing: 8) {
      Text("To:").foregroundStyle(ShareSheetColor.muted)
      ScrollView(.horizontal, showsIndicators: false) {
        HStack(spacing: 6) {
          ForEach(model.selected, id: \.key) { target in
            Button { model.toggle(target) } label: {
              HStack(spacing: 4) {
                Text(target.name).lineLimit(1)
                Image(systemName: "xmark").font(.caption2)
              }
              .padding(.horizontal, 8)
              .padding(.vertical, 4)
              .background(ShareSheetColor.chip, in: Capsule())
            }
            .buttonStyle(.plain)
            .foregroundStyle(ShareSheetColor.ink)
          }
          TextField("Agents", text: $model.query)
            .focused($toFocused)
            .textInputAutocapitalization(.never)
            .foregroundStyle(ShareSheetColor.ink)
            .frame(minWidth: 80)
        }
      }
    }
    .padding(.horizontal, 14)
    .padding(.vertical, 10)
    .background(ShareSheetColor.field, in: RoundedRectangle(cornerRadius: 22))
    .padding(.horizontal, 12)
  }

  private var matches: some View {
    ScrollView {
      VStack(alignment: .leading, spacing: 0) {
        ForEach(model.matches, id: \.key) { target in
          Button { model.toggle(target) } label: {
            HStack {
              Image(systemName: target.kind == "group" ? "person.3" : "sparkle")
              Text(target.name).lineLimit(1)
              Spacer()
            }
            .foregroundStyle(ShareSheetColor.ink)
            .padding(.vertical, 10)
          }
          .buttonStyle(.plain)
        }
      }
      .padding(.horizontal, 20)
    }
    .frame(maxHeight: 220)
  }

  private var attachment: some View {
    VStack(alignment: .leading, spacing: 8) {
      if model.phase == .sending || model.progress > 0 && model.phase != .idle {
        Text(model.status.isEmpty ? "Sending" : model.status)
          .font(.footnote)
          .foregroundStyle(ShareSheetColor.muted)
          .lineLimit(1)
        ProgressView(value: model.progress)
          .tint(ShareSheetColor.ink)
      }
      if model.phase == .sent {
        Label("Sent", systemImage: "checkmark.circle.fill")
          .foregroundStyle(ShareSheetColor.ink)
      }
      ForEach(Array(model.files.enumerated()), id: \.offset) { _, file in
        HStack {
          Image(systemName: file.type == .image ? "photo" : "doc")
          Text(file.metadata?.originalName ?? "File").lineLimit(1)
        }
        .foregroundStyle(ShareSheetColor.muted)
        .font(.footnote)
      }
      if let error = model.error {
        Text(error).font(.footnote).foregroundStyle(.red)
      }
    }
    .padding(.horizontal, 16)
    .padding(.bottom, 8)
  }

  private var composer: some View {
    HStack(alignment: .bottom, spacing: 10) {
      TextField("Add a note", text: $model.note, axis: .vertical)
        .lineLimit(1...4)
        .foregroundStyle(ShareSheetColor.ink)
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
    .padding(12)
    .background(ShareSheetColor.field, in: RoundedRectangle(cornerRadius: 18))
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
