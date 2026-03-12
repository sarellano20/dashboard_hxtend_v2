export default async function handler(req, res) {
  try {
    const response = await fetch("http://192.168.8.100:8000/xreal/status", {
      method: "GET",
    });

    const text = await response.text();

    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Content-Type", "application/json");

    if (!response.ok) {
      return res.status(response.status).send(text);
    }

    return res.status(200).send(text);
  } catch (error) {
    return res.status(500).json({
      status: "error",
      message: error.message,
    });
  }
}