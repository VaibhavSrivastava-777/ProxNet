/**
 * How this Android app wants pushes. From version 1.3.0 the app builds its own chat notifications
 * ("android2"), which is what allows grouping and replying. Older versions need ready-made ones.
 */
export const ANDROID_BUILDS_CHAT_PUSH = "android2";

export function androidPushPlatform(): string {
  const bridge = (window as unknown as { AndroidBridge?: { getPushPlatform?: () => string } }).AndroidBridge;
  try {
    return bridge?.getPushPlatform?.() === ANDROID_BUILDS_CHAT_PUSH ? ANDROID_BUILDS_CHAT_PUSH : "android";
  } catch {
    return "android";
  }
}
