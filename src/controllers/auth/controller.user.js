import { genrateToken } from "../../config/auth.js";
import prisma from "../../config/prismaClient.js";
import ApiError from "../../utils/ApiError.js";
import bcrypt from "bcryptjs"
import { safeParseImageArray, syncImageField, uploadImagesToCloudinary } from "../../utils/CloudinaryImageUtils.js";



const transform = (user) => {
  if (!user) return null;

  const { password, ...rest } = user;

  return {
    ...rest,
    id: user.id,
  };
};

const getPublicIdFromUrl = (url) => {
  try {
    const parts = url.split("/");
    const file = parts.pop();
    return file.split(".")[0];
  } catch {
    return null;
  }
};


//LOGIN USER
export const userLogin = async (req, res) => {
  const { email, password } = req.body;

  try {
    if (!email || !password) {
      throw new ApiError(400, "Email and password required");
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        adminProfile: true,
        sellerProfile: true,
        deliveryProfile: true,
      },
    });

    if (!user) {
      throw new ApiError(404, "User not found");
    }

    if (user.status !== "ACTIVE") {
      throw new ApiError(403, "Account is blocked or suspended");
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      throw new ApiError(401, "Invalid credentials");
    }

    const token = genrateToken(user.id);
    res.cookie("token", token, {
      httpOnly: true,
      secure: true,
      sameSite: "none",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({
      success: true,
      user: transform(user),
      token,
    });
  } catch (error) {
    res.status(error.statusCode || 500).json({
      success: false,
      message: error.message,
    });
  }
};

//CHECK USER LOGGED IN
export const getMe = async (req, res) => {
  res.json({
    success: true,
    user: transform(req.user),
  });
};


// SIGNUP USER
export const userSignup = async (req, res) => {
  const {
    name,
    email,
    password,
    role,
    city,
    location,
    phone,
    address,
    lat,
    lang,
    kitchenName,
    description,
    vehicleType,
    vehicleNumber,
    licenseNumber,
  } = req.body;

  try {
    if (!email || !password || !name || !role) {
      throw new ApiError(400, "Missing required details");
    }

    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw new ApiError(409, "Account already exists");
    }

    if (role === "ADMIN") {
      throw new ApiError(403, "Admin cannot signup directly");
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    // Upload images BEFORE transaction
    const uploadedImages = await uploadImagesToCloudinary(
      req.files?.UserImage || [],
      "user/user_images"
    );

    const result = await prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          name,
          email,
          password: hashedPassword,
          role,
          city: city || null,
          location,
          phone,
          address,
          lat,
          lang,
          userImage: JSON.stringify(uploadedImages), //save here
        },
      });

      if (role === "SELLER") {
        await tx.sellerProfile.create({
          data: {
            userId: newUser.id,
            kitchenName: kitchenName || name,
            description: description || "",
            status: "PENDING_VERIFICATION",
          },
        });
      }

      if (role === "DELIVERY") {
        await tx.deliveryProfile.create({
          data: {
            userId: newUser.id,
            vehicleType,
            vehicleNumber,
            licenseNumber,
            status: "INACTIVE",
          },
        });
      }

      return newUser;
    });

    const token = genrateToken(result.id);

    res.status(201).json({
      success: true,
      user: transform(result),
      token,
      message: "Account created successfully",
    });
  } catch (error) {
    res.status(error instanceof ApiError ? error.statusCode : 500).json({
      success: false,
      message: error.message,
    });
  }
};

//LOGOUT USER
export const userLogout = async (req, res) => {
  try {
    res.clearCookie("token", {
      httpOnly: true,
      secure: true,
      sameSite: "none",
    });

    res.json({ success: true, message: "Logged out successfully" });
  } catch (error) {
    res.status(error.statusCode || 500).json({
      success: false,
      message: error.message,
    });
  }
};


export const updateProfile = async (req, res) => {
  const {
    name,
    city,
    phone,
    removedUserImages = [],
    UserImage, // frontend may send [] to clear all
  } = req.body;

  try {
    // Get existing user
    const existingUser = await prisma.user.findUnique({
      where: { id: req.user.id },
    });

    if (!existingUser) {
      throw new ApiError(404, "User not found");
    }

    // Parse existing images safely
    const existingImages = safeParseImageArray(existingUser.userImage);

    // Detect clear all case
    const clearAll =
      Array.isArray(UserImage) && UserImage.length === 0;

    // Sync images (main magic)
    const finalImages = await syncImageField({
      existing: existingImages,
      removed: removedUserImages,
      clearAll,
      newFiles: req.files?.UserImage || null,
      folder: "user/user_images",
      folderPrefix: "user/user_images",
    });

    // Update user
    const updated = await prisma.user.update({
      where: { id: req.user.id },
      data: {
        ...(name && { name }),
        ...(city && { city }),
        ...(phone && { phone }),
        userImage: JSON.stringify(finalImages),
      },
    });

    res.json({
      success: true,
      user: transform(updated),
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

