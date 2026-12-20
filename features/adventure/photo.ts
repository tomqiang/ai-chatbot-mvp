// One compressed copy per date. Keep binary data out of the diary index.
export const maxPhotoChars = 224_000
export const jpegPrefix = 'data:image/jpeg;base64,'

export type MomentEdit = {
  moment: string
  previous: string
  previousPhoto?: string
  photo?: string | null // omitted keeps the current picture, null removes it
}

export function isDiaryPhoto(value: string) {
  if (value.length > maxPhotoChars || !value.startsWith(jpegPrefix)) return false
  const encoded = value.slice(jpegPrefix.length)
  if (encoded.length % 4 || !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return false
  const bytes = Buffer.from(encoded, 'base64')
  return bytes.length > 100 && bytes.readUInt16BE(bytes.length - 2) === 0xffd9
}
