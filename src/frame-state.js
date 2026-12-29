// Build one string that holds every value a paused frame must notice.
// Include the raw yaw and pitch. A rotate gesture changes them before
// the render updates the smoothed view angles.
export function frameSignature(view) {
  return [
    view.revision,
    view.liveCount,
    view.fadeActive,
    view.span,
    view.walking,
    view.drop,
    view.avatarYaw,
    view.yaw,
    view.pitch,
    view.viewYaw,
    view.viewPitch,
    view.zoom,
    view.width,
    view.height,
    view.labels,
    ...view.focus,
  ].join('/')
}
