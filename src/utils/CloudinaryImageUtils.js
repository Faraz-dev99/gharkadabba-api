import cloudinary from "../config/cloudinary.js";
import fs from "fs";

/**
 * Extracts the Cloudinary public ID from a secure URL.
 * e.g. "https://res.cloudinary.com/.../customer/customer_images/abc123.jpg"
 *      → "abc123"
 */
export const getPublicIdFromUrl = (url) => {
  try {
    const parts = url.split("/");
    const filename = parts[parts.length - 1];
    return filename.split(".")[0]; // strip extension
  } catch {
    return null;
  }
};

/**
 * Safely parses a JSON string or returns the value as-is.
 * Returns [] as fallback for image array fields.
 */
export const safeParseImageArray = (value) => {
  if (Array.isArray(value)) return value;
  if (!value || value === "") return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

/**
 * Uploads an array of multer files to a Cloudinary folder.
 * Deletes the local temp file after each upload.
 *
 * @param {Express.Multer.File[]} files   - Array of multer file objects
 * @param {string}               folder  - Cloudinary folder path (e.g. "customer/customer_images")
 * @param {object}               options - Optional Cloudinary upload options (merged with defaults)
 * @returns {Promise<string[]>}           - Array of secure_url strings
 *
 * @example
 * const urls = await uploadImagesToCloudinary(
 *   req.files.CustomerImage,
 *   "customer/customer_images"
 * );
 */
export const uploadImagesToCloudinary = async (
  files = [],
  folder,
  options = {}
) => {
  if (!files.length) return [];

  const uploads = files.map((file) =>
    cloudinary.uploader
      .upload(file.path, {
        folder,
        transformation: [{ width: 1000, crop: "limit" }],
        ...options, // caller can override transformation, resource_type, etc.
      })
      .then((result) => {
        fs.unlinkSync(file.path); // clean up temp file
        return result.secure_url;
      })
  );

  return Promise.all(uploads);
};

/**
 * Deletes specific images from Cloudinary by their URLs,
 * then removes them from the provided existing array.
 *
 * @param {string[]} urlsToRemove  - URLs the client wants to delete
 * @param {string[]} existingUrls  - Current stored URLs for this field
 * @param {string}   folderPrefix  - Cloudinary folder prefix used when destroying
 *                                   (e.g. "customer/customer_images")
 * @returns {Promise<string[]>}     - Updated URL array with removed items filtered out
 *
 * @example
 * CustomerImage = await removeSpecificImages(
 *   updateData.removedCustomerImages,
 *   CustomerImage,
 *   "customer/customer_images"
 * );
 */
export const removeSpecificImages = async (
  urlsToRemove = [],
  existingUrls = [],
  folderPrefix
) => {
  if (!urlsToRemove.length) return existingUrls;

  await Promise.all(
    urlsToRemove.map((url) => {
      const publicId = getPublicIdFromUrl(url);
      if (!publicId) return null;
      return cloudinary.uploader.destroy(`${folderPrefix}/${publicId}`);
    })
  );

  return existingUrls.filter((url) => !urlsToRemove.includes(url));
};

/**
 * Deletes ALL images in the existing array from Cloudinary.
 *
 * @param {string[]} existingUrls - Current stored URLs to wipe
 * @param {string}   folderPrefix - Cloudinary folder prefix
 * @returns {Promise<[]>}          - Always returns an empty array
 *
 * @example
 * CustomerImage = await removeAllImages(CustomerImage, "customer/customer_images");
 */
export const removeAllImages = async (existingUrls = [], folderPrefix) => {
  if (!existingUrls.length) return [];

  await Promise.all(
    existingUrls.map((url) => {
      const publicId = getPublicIdFromUrl(url);
      if (!publicId) return null;
      return cloudinary.uploader.destroy(`${folderPrefix}/${publicId}`);
    })
  );

  return [];
};

/**
 * All-in-one helper that handles the full update cycle for a single image field:
 *   1. Removes specifically flagged images
 *   2. Wipes all images if an empty array was explicitly sent
 *   3. Uploads any new files
 *
 * @param {object} config
 * @param {string[]}                    config.existing        - Current stored URLs (already parsed)
 * @param {string[]}                    config.removed         - URLs the client flagged for removal
 * @param {boolean}                     config.clearAll        - True when client sent an explicit []
 * @param {Express.Multer.File[]|null}  config.newFiles        - New multer files (req.files?.FieldName)
 * @param {string}                      config.folder          - Cloudinary upload folder
 * @param {string}                      config.folderPrefix    - Cloudinary destroy prefix (usually same as folder)
 * @param {object}                      [config.uploadOptions] - Extra Cloudinary upload options
 * @returns {Promise<string[]>}          - Final URL array ready to JSON.stringify and save
 *
 * @example
 * const finalImages = await syncImageField({
 *   existing:     safeParseImageArray(existing.CustomerImage),
 *   removed:      updateData.removedCustomerImages,
 *   clearAll:     Array.isArray(updateData.CustomerImage) && updateData.CustomerImage.length === 0,
 *   newFiles:     req.files?.CustomerImage,
 *   folder:       "customer/customer_images",
 *   folderPrefix: "customer/customer_images",
 * });
 * updateData.CustomerImage = JSON.stringify(finalImages);
 */
export const syncImageField = async ({
  existing = [],
  removed = [],
  clearAll = false,
  newFiles = null,
  folder,
  folderPrefix,
  uploadOptions = {},
}) => {
  let urls = [...existing];

  // Step 1 — remove specific images flagged by the client
  if (removed.length) {
    urls = await removeSpecificImages(removed, urls, folderPrefix);
  }

  // Step 2 — wipe everything if the client explicitly sent []
  if (clearAll) {
    urls = await removeAllImages(urls, folderPrefix);
  }

  // Step 3 — upload new files and append their URLs
  if (newFiles?.length) {
    const uploaded = await uploadImagesToCloudinary(newFiles, folder, uploadOptions);
    urls.push(...uploaded);
  }

  return urls;
};