import { updateDevice } from "../../lib/deviceStore";

export default function handler(req, res) {
  try {
    if (req.method !== "GET") {
      return res.status(405).json({
        status: "error",
        message: "Method not allowed",
      });
    }

    const { id, name } = req.query;
    const device = updateDevice({ id, name });

    if (!device) {
      return res.status(404).json({
        status: "error",
        message: "Device not found",
      });
    }

    return res.status(200).json({
      status: "ok",
      data: device,
    });
  } catch (error) {
    console.error("API /update-device error:", error);

    return res.status(500).json({
      status: "error",
      message: error.message || "Internal server error",
    });
  }
}