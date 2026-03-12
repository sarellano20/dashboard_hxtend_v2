export default async function handler(req, res) {
  try {
    const response = await fetch("http://192.168.8.221:8000/mappings");
    const text = await response.text();

    if (!response.ok) {
      return res.status(response.status).send(text);
    }

    try {
      const json = JSON.parse(text);
      return res.status(200).json(json);
    } catch {
      return res.status(200).send(text);
    }
  } catch (error) {
    return res.status(500).json({
      error: true,
      message: error.message || "Failed to fetch mappings",
    });
  }
}