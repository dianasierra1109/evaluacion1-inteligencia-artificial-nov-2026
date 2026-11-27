export default async (request) => {
    if (request.method !== "POST") {
        return new Response(JSON.stringify({ error: "Método no permitido" }), {
            status: 405,
            headers: { "Content-Type": "application/json" }
        });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        return new Response(
            JSON.stringify({ error: "Falta GEMINI_API_KEY en las variables de entorno de Netlify." }),
            { status: 500, headers: { "Content-Type": "application/json" } }
        );
    }

    try {
        const { prompt, systemInstruction, model = "gemini-3.1-flash-lite" } = await request.json();

        if (!prompt || typeof prompt !== "string") {
            return new Response(JSON.stringify({ error: "El campo prompt es obligatorio." }), {
                status: 400,
                headers: { "Content-Type": "application/json" }
            });
        }

        const url = `https://generativelanguage.googleapis.com/v1beta/interactions?key=${apiKey}`;
        const apiRes = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                model,
                system_instruction: systemInstruction,
                input: prompt
            })
        });

        const data = await apiRes.json().catch(() => null);

        if (!apiRes.ok) {
            return new Response(
                JSON.stringify({ error: data?.error?.message || `Error HTTP ${apiRes.status}` }),
                { status: apiRes.status, headers: { "Content-Type": "application/json" } }
            );
        }

        const reply =
            data?.output_text ||
            data?.outputs?.find((item) => item.type === "text")?.text ||
            data?.steps?.flatMap((s) => s.content || []).find((c) => c.type === "text")?.text ||
            "";

        return new Response(JSON.stringify({ reply }), {
            status: 200,
            headers: { "Content-Type": "application/json" }
        });
    } catch (err) {
        return new Response(JSON.stringify({ error: err.message || "Error interno" }), {
            status: 500,
            headers: { "Content-Type": "application/json" }
        });
    }
};