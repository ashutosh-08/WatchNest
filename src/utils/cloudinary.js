import {v2 as cloudinary} from "cloudinary";
import fs from "fs";

const toHttps = (url) => {
    if (!url || typeof url !== "string") return url;
    return url.replace(/^http:\/\//i, "https://");
};

const ensureCloudinaryConfigured = () => {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;

    if (!cloudName || !apiKey || !apiSecret) {
        throw new Error("Cloudinary env vars missing: CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET");
    }

    cloudinary.config({
        cloud_name: cloudName,
        api_key: apiKey,
        api_secret: apiSecret,
    });
};

const uploadOnCloudinary = async (localFilePath) => {
    try {
        if (!localFilePath) return null;
        ensureCloudinaryConfigured();
        
        // Upload the file on cloudinary
        const response = await cloudinary.uploader.upload(localFilePath, {
            resource_type: "auto"
        });
        const secureUrl = toHttps(response?.secure_url || response?.url);
        
        // File has been uploaded successfully
        console.log("File uploaded successfully on cloudinary!\n", secureUrl);
        
        // Remove the locally saved temporary file from server
        fs.unlinkSync(localFilePath);
        
        return {
            ...response,
            url: secureUrl,
            secure_url: secureUrl,
        };
    }   
    catch (error) {
        // Remove the locally saved temporary file on error
        if (fs.existsSync(localFilePath)) {
            fs.unlinkSync(localFilePath);
        }
        
        console.error("Error uploading to Cloudinary:", error);
        return null;
    }
};
    
const extractCloudinaryPublicId = (assetUrl, resourceType = "image") => {
    if (!assetUrl || typeof assetUrl !== "string") return null;
    try {
        const parsed = new URL(assetUrl);
        if (!parsed.hostname.endsWith("cloudinary.com")) return null;

        const uploadMarker = "/upload/";
        const uploadIndex = parsed.pathname.indexOf(uploadMarker);
        if (uploadIndex === -1) return null;

        let afterUpload = parsed.pathname.slice(uploadIndex + uploadMarker.length);
        const versionMatch = afterUpload.match(/(?:^|\/)v\d+\//);
        if (versionMatch) {
            afterUpload = afterUpload.slice(versionMatch.index + versionMatch[0].length);
        }

        const decoded = decodeURIComponent(afterUpload).replace(/^\/+/, "");
        if (!decoded) return null;

        if (resourceType === "raw") {
            return decoded;
        }
        return decoded.replace(/\.[^./]+$/, "");
    } catch {
        return null;
    }
};

const deleteFromCloudinary = async (assetUrl, resourceType = "image") => {
    const publicId = extractCloudinaryPublicId(assetUrl, resourceType);
    if (!publicId) return null;

    try {
        ensureCloudinaryConfigured();
        return await cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
    } catch (error) {
        console.error("Error deleting from Cloudinary:", error);
        return null;
    }
};

export { uploadOnCloudinary, deleteFromCloudinary };
