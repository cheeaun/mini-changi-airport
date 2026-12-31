// Shared launch options for Chrome scripts and tests.
// Use the native GPU when macOS has it. Fall back to SwiftShader in CI and
// on hosts without a GPU.
export const browserArgs =
  process.platform === 'darwin'
    ? ['--use-angle=metal']
    : ['--enable-unsafe-swiftshader']

export const launchOptions = { channel: 'chrome', args: browserArgs }
