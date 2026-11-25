import { AuthError } from "./auth-security.mjs";
export function signatureImage(image) {
  if (image === null || image === "") return null;
  if (
    typeof image !== "string" ||
    image.length > 400000 ||
    !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(image)
  )
    throw new AuthError("Importez une signature au format image PNG.");
  const bytes = Buffer.from(image.slice(22), "base64");
  if (
    bytes.length < 45 ||
    !bytes
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
    bytes.toString("ascii", 12, 16) !== "IHDR" ||
    bytes.toString("ascii", bytes.length - 8, bytes.length - 4) !== "IEND"
  )
    throw new AuthError("Image de signature invalide.");
  const width = bytes.readUInt32BE(16),
    height = bytes.readUInt32BE(20);
  if (!width || !height || width > 2000 || height > 1000)
    throw new AuthError(
      "La signature doit mesurer au maximum 2000 × 1000 pixels.",
    );
  return image;
}
