import jwt from "jsonwebtoken";

import ApiError from "../utils/ApiError.js";
import prisma from "../config/prismaClient.js";



//protect api route
export const protectRoute = async (req, res, next) => {
  try {
    const token = req.headers.token || req.cookies.token;

    if (!token) {
      throw new ApiError(401, "Access denied. No token provided");
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      include: {
        adminProfile: true,
        sellerProfile: true,
        deliveryProfile: true,
      },
    });

    if (!user) {
      throw new ApiError(404, "User not found");
    }

    // 🔥 Global user check
    if (user.status !== "ACTIVE") {
      throw new ApiError(403, "Account is not active");
    }

    // 🔥 Admin check
    if (
      user.role === "ADMIN" &&
      (!user.adminProfile || user.adminProfile.status !== "ACTIVE")
    ) {
      throw new ApiError(403, "Admin access disabled");
    }

    // 🔥 Seller check
    if (
      user.role === "SELLER" &&
      (!user.sellerProfile ||
        user.sellerProfile.status !== "ACTIVE")
    ) {
      throw new ApiError(403, "Seller not approved yet");
    }

    // 🔥 Delivery check
    if (
      user.role === "DELIVERY" &&
      (!user.deliveryProfile ||
        user.deliveryProfile.status !== "ACTIVE")
    ) {
      throw new ApiError(403, "Delivery account not active");
    }

    req.user = user;
    next();
  } catch (error) {
    if (error instanceof ApiError) {
      return res
        .status(error.statusCode)
        .json({ success: false, message: error.message });
    }

    if (error.name === "JsonWebTokenError") {
      return res.status(401).json({ success: false, message: "Invalid token" });
    }

    if (error.name === "TokenExpiredError") {
      return res.status(401).json({ success: false, message: "Token expired" });
    }

    return res.status(500).json({ success: false, message: error.message });
  }
};

// super admin and admin access
export const requireSuperAdmin = (req, res, next) => {
  try {
    if (req.user.role !== "ADMIN") {
      throw new ApiError(403, "Admin access required");
    }

    if (!req.user.adminProfile?.isSuperAdmin) {
      throw new ApiError(403, "Super admin access required");
    }

    next();
  } catch (error) {
    res
      .status(error.statusCode || 500)
      .json({ success: false, message: error.message });
  }
};

export const requireAdmin = (req, res, next) => {
  try {
    if (req.user.role !== "ADMIN") {
      throw new ApiError(403, "Admin access required");
    }

    if (!req.user.adminProfile) {
      throw new ApiError(403, "Admin profile missing");
    }

    if (req.user.adminProfile.status !== "ACTIVE") {
      throw new ApiError(403, "Admin disabled");
    }

    next();
  } catch (error) {
    res
      .status(error.statusCode || 500)
      .json({ success: false, message: error.message });
  }
};

// Require Role (ADMIN, SELLER, DELIEVERY, USER)
export const requireRole = (...roles) => {
  return (req, res, next) => {
    try {
      if (!roles.includes(req.user.role)) {
        throw new ApiError(403, "Access denied");
      }
      next();
    } catch (error) {
      res
        .status(error.statusCode || 500)
        .json({ success: false, message: error.message });
    }
  };
};



export const requireSeller = (req, res, next) => {
  try {
    if (req.user.role !== "SELLER") {
      throw new ApiError(403, "Seller access required");
    }

    if (!req.user.sellerProfile) {
      throw new ApiError(403, "Seller profile not found");
    }

    if (req.user.sellerProfile.status !== "ACTIVE") {
      throw new ApiError(403, "Seller not approved");
    }

    req.sellerId = req.user.sellerProfile.id;

    next();
  } catch (error) {
    res
      .status(error.statusCode || 500)
      .json({ success: false, message: error.message });
  }
};

export const requireDelivery = (req, res, next) => {
  try {
    if (req.user.role !== "DELIVERY") {
      throw new ApiError(403, "Delivery access required");
    }

    if (!req.user.deliveryProfile) {
      throw new ApiError(403, "Delivery profile not found");
    }

    if (req.user.deliveryProfile.status !== "ACTIVE") {
      throw new ApiError(403, "Delivery not active");
    }

    req.deliveryId = req.user.deliveryProfile.id;

    next();
  } catch (error) {
    res
      .status(error.statusCode || 500)
      .json({ success: false, message: error.message });
  }
};


export const enforceClientScope = (getClientIdFromResource) => {
  return async (req, res, next) => {
    try {
      const resourceClientId = await getClientIdFromResource(req);

      if (!resourceClientId) {
        throw new ApiError(404, "Resource not found");
      }

      if (req.clientId !== resourceClientId) {
        throw new ApiError(403, "Access denied (cross-client)");
      }

      next();
    } catch (error) {
      res
        .status(error.statusCode || 500)
        .json({ success: false, message: error.message });
    }
  };
};