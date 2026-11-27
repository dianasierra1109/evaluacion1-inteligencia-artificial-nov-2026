// ENDPOINT DE FUNCION EN NETLIFY (PROTEGE LA API KEY EN EL SERVIDOR)
const CHAT_ENDPOINT = "/.netlify/functions/chat";

// MODELOS HABILITADOS EN TU PROYECTO EN ORDEN DE PRUEBA
const MODELS_PRIORITY = [
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash-lite",
    "gemini-3.7-flash",
    "gemini-4-hydrogen",
    "gemini-3.8-flash"
];

// TIEMPO MAXIMO DE ESPERA POR INTENTO (20 SEGUNDOS)
const REQUEST_TIMEOUT_MS = 20000;

// MAXIMO DE MENSAJES PREVIOS A INCLUIR PARA MANTENER EL CONTEXTO
const MAX_HISTORY_MESSAGES = 10;

// REFERENCIAS A LOS ELEMENTOS DEL DOM
const chatForm = document.getElementById("chat-form");
const userInput = document.getElementById("user-input");
const chatMessages = document.getElementById("chat-messages");
const sendBtn = document.getElementById("send-btn");

// HISTORIAL EN MEMORIA DE LA CONVERSACION ACTUAL
const conversationHistory = [];

// INSTRUCCION DE CONTEXTO PARA DEFINIR EL ROL DEL ASISTENTE NLP
const SYSTEM_CONTEXT = `Eres un asistente virtual académico de la Universidad Experimental de las Telecomunicaciones e Informática (UNETI), desarrollado para el PNF en Ingeniería en Informática. Responde de forma clara, amable, precisa y estructurada en español usando encabezados (###), listas, tablas y negritas cuando sea útil. Mantén coherencia con los mensajes anteriores de la conversación.`;

// EVENTO PRINCIPAL AL ENVIAR EL FORMULARIO
chatForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const text = userInput.value.trim();
    if (!text) return;

    // MOSTRAR MENSAJE DEL USUARIO Y BLOQUEAR CONTROLES
    appendMessage(text, "user");
    userInput.value = "";
    setFormState(false);

    // MENSAJE TEMPORAL DE CARGA
    const loadingId = appendMessage("Procesando respuesta...", "bot");

    try {
        const botReply = await fetchWithModelFallback(text, loadingId);

        // GUARDAR TURNO EXITOSO EN EL HISTORIAL DE CONVERSACION
        conversationHistory.push({ role: "user", text });
        conversationHistory.push({ role: "bot", text: botReply });
        trimConversationHistory();

        updateMessage(loadingId, botReply, true);
    } catch (error) {
        const msg = error.name === "AbortError"
            ? "Tiempo de espera agotado en los modelos probados."
            : error.message;
        updateMessage(loadingId, `Error: ${msg}`, false);
        console.error("Detalle del error:", error);
    } finally {
        setFormState(true);
    }
});

// RECORTAR HISTORIAL PARA NO EXCEDER EL LIMITE CONFIGURADO
function trimConversationHistory() {
    while (conversationHistory.length > MAX_HISTORY_MESSAGES) {
        conversationHistory.shift();
    }
}

// CONSTRUIR EL PROMPT CON EL HISTORIAL PREVIO Y EL MENSAJE ACTUAL
function buildContextualInput(currentPrompt) {
    if (conversationHistory.length === 0) {
        return currentPrompt;
    }

    const formattedHistory = conversationHistory
        .map((item) => {
            const speaker = item.role === "user" ? "Usuario" : "Asistente";
            return `${speaker}: ${item.text}`;
        })
        .join("\n\n");

    return `Historial reciente de la conversación:\n${formattedHistory}\n\nUsuario: ${currentPrompt}\nAsistente:`;
}

// INTENTA CON CADA MODELO DE LA LISTA HASTA QUE UNO RESPONDA
async function fetchWithModelFallback(promptText, loadingId) {
    let lastError = null;

    for (let i = 0; i < MODELS_PRIORITY.length; i++) {
        const currentModel = MODELS_PRIORITY[i];
        try {
            if (i > 0) {
                updateMessage(loadingId, `Reintentando con ${currentModel}...`, false);
            }
            return await fetchAIResponse(promptText, currentModel);
        } catch (error) {
            lastError = error;
            console.warn(`Fallo con ${currentModel}:`, error.message);
        }
    }

    throw lastError || new Error("Ningún modelo respondió.");
}

// PETICION HTTP POST A LA FUNCION DE NETLIFY
async function fetchAIResponse(promptText, modelName) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    const contextualInput = buildContextualInput(promptText);

    try {
        const response = await fetch(CHAT_ENDPOINT, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                prompt: contextualInput,
                systemInstruction: SYSTEM_CONTEXT,
                model: modelName
            }),
            signal: controller.signal
        });

        const data = await response.json().catch(() => null);

        if (!response.ok) {
            throw new Error(data?.error || `Error HTTP: ${response.status}`);
        }

        if (!data?.reply) {
            throw new Error("La respuesta no contiene texto legible.");
        }

        return data.reply;
    } finally {
        clearTimeout(timeoutId);
    }
}

// ESCAPAR CARACTERES HTML PARA EVITAR INYECCION DE CODIGO
function escapeHTML(str) {
    return str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// APLICAR FORMATO INLINE (NEGRITAS Y CURSIVAS)
function formatInlineMarkdown(text) {
    return text
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .replace(/\*(.+?)\*/g, "<em>$1</em>");
}

// DIVIDIR UNA FILA MARKDOWN "| col1 | col2 |" EN CELDAS LIMPIAS
function splitTableRow(line) {
    let clean = line.trim();
    if (clean.startsWith("|")) clean = clean.slice(1);
    if (clean.endsWith("|")) clean = clean.slice(0, -1);
    return clean.split("|").map((cell) => cell.trim());
}

// DETECTAR FILA SEPARADORA DE TABLA MARKDOWN (EJ: | :--- | :---: | ---: |)
function isTableSeparator(line) {
    const cells = splitTableRow(line);
    if (cells.length === 0) return false;
    return cells.every((cell) => /^:?-{2,}:?$/.test(cell));
}

// CONVERTIR MARKDOWN DE LA RESPUESTA A HTML ESTRUCTURADO (INCLUYENDO TABLAS)
function formatBotResponse(rawText) {
    const safeText = escapeHTML(rawText);
    const lines = safeText.split(/\r?\n/);
    let html = "";
    let inUnorderedList = false;
    let inOrderedList = false;
    let i = 0;

    const closeLists = () => {
        if (inUnorderedList) {
            html += "</ul>";
            inUnorderedList = false;
        }
        if (inOrderedList) {
            html += "</ol>";
            inOrderedList = false;
        }
    };

    while (i < lines.length) {
        const line = lines[i];
        const trimmed = line.trim();

        // DETECTAR BLOQUE DE TABLA: FILA ACTUAL CON "|" Y SIGUIENTE FILA SEPARADORA
        if (
            trimmed.includes("|") &&
            i + 1 < lines.length &&
            lines[i + 1].trim().includes("|") &&
            isTableSeparator(lines[i + 1])
        ) {
            closeLists();

            const headers = splitTableRow(trimmed);
            html += `<div class="table-wrapper"><table><thead><tr>`;
            for (const h of headers) {
                html += `<th>${formatInlineMarkdown(h)}</th>`;
            }
            html += `</tr></thead><tbody>`;

            // SALTAR ENCABEZADO (i) Y SEPARADOR (i + 1)
            i += 2;

            while (i < lines.length) {
                const rowTrimmed = lines[i].trim();
                if (!rowTrimmed || !rowTrimmed.includes("|")) {
                    break;
                }
                const cells = splitTableRow(rowTrimmed);
                html += `<tr>`;
                for (let c = 0; c < headers.length; c++) {
                    const cellContent = cells[c] ?? "";
                    html += `<td>${formatInlineMarkdown(cellContent)}</td>`;
                }
                html += `</tr>`;
                i++;
            }

            html += `</tbody></table></div>`;
            continue;
        }

        // LINEA VACIA: CERRAR LISTAS ACTIVAS
        if (!trimmed) {
            closeLists();
            i++;
            continue;
        }

        // ENCABEZADOS (### O ##)
        if (/^#{1,3}\s+/.test(trimmed)) {
            closeLists();
            const headingText = formatInlineMarkdown(trimmed.replace(/^#{1,3}\s+/, ""));
            html += `<h3>${headingText}</h3>`;
            i++;
            continue;
        }

        // LISTA CON VIÑETAS (* O -)
        if (/^[\*\-]\s+/.test(trimmed)) {
            if (inOrderedList) {
                html += "</ol>";
                inOrderedList = false;
            }
            if (!inUnorderedList) {
                html += "<ul>";
                inUnorderedList = true;
            }
            const itemText = formatInlineMarkdown(trimmed.replace(/^[\*\-]\s+/, ""));
            html += `<li>${itemText}</li>`;
            i++;
            continue;
        }

        // LISTA NUMERADA (1. 2. 3.)
        if (/^\d+\.\s+/.test(trimmed)) {
            if (inUnorderedList) {
                html += "</ul>";
                inUnorderedList = false;
            }
            if (!inOrderedList) {
                html += "<ol>";
                inOrderedList = true;
            }
            const itemText = formatInlineMarkdown(trimmed.replace(/^\d+\.\s+/, ""));
            html += `<li>${itemText}</li>`;
            i++;
            continue;
        }

        // PARRAFO NORMAL
        closeLists();
        html += `<p>${formatInlineMarkdown(trimmed)}</p>`;
        i++;
    }

    closeLists();
    return html;
}

// AGREGAR BURBUJA DE MENSAJE AL CHAT
function appendMessage(text, sender) {
    const messageDiv = document.createElement("div");
    const uniqueId = "msg-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6);
    messageDiv.id = uniqueId;
    messageDiv.classList.add("message", sender === "user" ? "user-message" : "bot-message");

    const contentDiv = document.createElement("div");
    contentDiv.classList.add("message-content");
    contentDiv.textContent = text;

    const timeSpan = document.createElement("span");
    timeSpan.classList.add("message-time");
    timeSpan.textContent = getCurrentTime();

    messageDiv.appendChild(contentDiv);
    messageDiv.appendChild(timeSpan);
    chatMessages.appendChild(messageDiv);

    chatMessages.scrollTop = chatMessages.scrollHeight;
    return uniqueId;
}

// ACTUALIZAR MENSAJE EXISTENTE (CON FORMATO HTML SI ES RESPUESTA DEL BOT)
function updateMessage(elementId, newText, useRichFormat = false) {
    const messageElement = document.getElementById(elementId);
    if (messageElement) {
        const contentDiv = messageElement.querySelector(".message-content");
        if (useRichFormat) {
            contentDiv.innerHTML = formatBotResponse(newText);
        } else {
            contentDiv.textContent = newText;
        }
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }
}

// HABILITAR O DESHABILITAR FORMULARIO
function setFormState(isEnabled) {
    userInput.disabled = !isEnabled;
    sendBtn.disabled = !isEnabled;
    if (isEnabled) userInput.focus();
}

// OBTENER HORA ACTUAL FORMATEADA
function getCurrentTime() {
    const now = new Date();
    return now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}