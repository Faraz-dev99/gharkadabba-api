import express from "express";
import { getMe, userLogin, userLogout, userSignup } from "../../controllers/auth/controller.user.js";
import upload from "../../config/multer.js";
import { protectRoute } from "../../middlewares/auth.js";


const userRoutes = express.Router();

// Public routes
userRoutes.post(
    "/signup",
    upload.fields([
        { name: "UserImage", maxCount: 5 },
    ]),
    userSignup);
userRoutes.post("/login", userLogin);
userRoutes.post("/logout", protectRoute, userLogout);
userRoutes.get("/getme", protectRoute, getMe);

export default userRoutes;