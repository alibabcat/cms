/**
 * A teacher's resting picture: their animation (GIF / WebP), or '' when they have none.
 * Kept out of TeacherPhoto.jsx ('use client') so server pages can call it too.
 */
export const restingImage = (t) => t?.transitionGifUrl || ''
