import express from "express";
import cors from "cors";

import cookieParser from "cookie-parser";
import userRoutes from "./routes/auth/route.user.js";
import { errorHandler } from "./middlewares/errorHandler.js";


const app = express();
app.use(cookieParser());

app.use(
  cors({
    origin: [
      "http://localhost:3000",
      "http://localhost:5678/",
      "https://app.estateai.in",
      "https://estateai.in",
      "https://estateai-lead.vercel.app"

    ],
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
    credentials: true,
  })
);
app.use(express.json());

app.use("/api/auth", userRoutes);


app.use(errorHandler);

export default app;