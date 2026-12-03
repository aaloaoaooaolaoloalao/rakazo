/** Stand-in for the `expo` package. Its published entry loads a runtime Node cannot import. */
const nativeModule = new Proxy(
  {},
  {
    get(_target, property) {
      if (property === "then") return undefined;
      return class {};
    },
  },
);

export function reloadAppAsync(): Promise<void> {
  return Promise.resolve();
}

export function requireOptionalNativeModule(): null {
  return null;
}

export function requireNativeModule(): object {
  return nativeModule;
}

export function requireNativeView(): () => null {
  return () => null;
}

export function useEventListener(): void {}
