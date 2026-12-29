/**
 * Upload an image file directly to Cloudinary using the configured unsigned preset.
 * Returns the secure_url string, or null if upload fails / env vars are missing.
 */
export async function uploadImageToCloudinary(file) {
  if (!file) return null;

  const preset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;

  if (!preset || !cloudName) {
    console.error("Cloudinary environment variables are missing");
    return null;
  }

  const data = new FormData();
  data.append("file", file);
  data.append("upload_preset", preset);
  data.append("cloud_name", cloudName);

  try {
    const resp = await fetch(
      `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
      {
        method: "POST",
        body: data,
      },
    );
    const json = await resp.json();
    return json.secure_url || null;
  } catch (err) {
    console.error("Cloudinary upload error:", err);
    return null;
  }
}
