import { getDevices, removeDisconnectedDevices } from "../../lib/deviceStore";

export default function handler(req, res) {
  try {
    if (req.method !== "GET") {
      return res.status(405).json({
        status: "error",
        message: "Method not allowed",
      });
    }

    removeDisconnectedDevices();

    const connectedDevices = getDevices().filter(
      (item) => Number(item.status) === 1
    );

    return res.status(200).json(connectedDevices);
  } catch (error) {
    console.error("API /devices error:", error);

    return res.status(500).json({
      status: "error",
      message: error.message || "Internal server error",
    });
  }
}