const MAX_THINKING_LEVEL = {
    "gemini-4-carbon": "HIGH",
    "gemini-4-neon": "XHIGH",
    "gemini-4-hydrogen": "XHIGH"
};

function extractAnswer(data) {
    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const visible = parts.filter((part) => part.text && !part.thought).map((part) => part.text);
    if (visible.length) {
        return visible.join("\n");
    }
    const blockReason = data.promptFeedback?.blockReason;
    if (blockReason) {
        return `Запит заблоковано: ${blockReason}`;
    }
    return "Не вдалося отримати відповідь.";
}

document.addEventListener('DOMContentLoaded', function() {
    const captureButton = document.getElementById('captureButton');
    const answerArea = document.getElementById('answerArea');
    const promptArea = document.getElementById('promptArea');
    let geminiApiKey = null; 

    function log(message) {
        chrome.runtime.sendMessage({ log: message });
    }


    // Save prompt to storage on unload
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") {
            chrome.storage.sync.set({ promptText: promptArea.value });
            chrome.storage.sync.set({ modelUrl: modelUrl.value });
        }
    });
    
    
    //load stored prompt
    chrome.storage.sync.get("promptText", (data) => {
        if (data.promptText) {
            promptArea.value = data.promptText;
            //log(data.promptText + ' prompt завантажено'); 
            
        }
        else {
            promptArea.value = chrome.i18n.getMessage("default_prompt");            
        }
    });
    chrome.storage.sync.get("modelUrl", (data) => {
        if (!data.modelUrl) {
            return;
        }
        const stored = data.modelUrl;
        const fromUrl = stored.match(/models\/([^:/?]+)/);
        const modelId = fromUrl ? fromUrl[1] : stored;
        const hasOption = [...modelUrl.options].some((option) => option.value === modelId);
        if (hasOption) {
            modelUrl.value = modelId;
        }
    });

    // Функція для завантаження API ключа з key.txt
    function loadApiKey() {
        return fetch('key.txt') // Завантажуємо файл key.txt з кореня розширення
            .then(response => {
                if (!response.ok) {
                    throw new Error(`Помилка завантаження key.txt: ${response.status} ${response.statusText}
                        Додайте файл key.txt у корінь розширення і покладіть туди API ключ 
                        (його мождна отримати у https://aistudio.google.com/   Get API key-(ліворуч вгорі))`);
                }
                return response.text();
            })
            .then(text => {
                geminiApiKey = text.replace(/^\uFEFF/, "").trim();
                if (!geminiApiKey) {
                    throw new Error('API ключ не знайдено у файлі key.txt.');
                }
                log('API ключ завантажено.'); 

            })
            .catch(error => {
                answerArea.textContent = `Помилка завантаження API ключа: ${error.message}`;
                console.error('Помилка завантаження API ключа:', error);
                throw error; // Прокидаємо помилку далі, щоб зупинити ініціалізацію
            });
    }

  

    // Завантажуємо API ключ перед додаванням обробника подій кнопки
    loadApiKey()        
        .then(() => {
            captureButton.addEventListener("click", function() {
                log("Кнопка натиснута");

                answerArea.textContent = "Завантаження зображення...";
            
                chrome.runtime.sendMessage({ action: "capture_screen" }, (response) => {
                    if (!response.success) {
                        answerArea.textContent = "Помилка знімку екрану: " + response.error;
                        return;
                    }
            
                    answerArea.textContent = "Відправка зображення до Gemini...";

                    const modelId = document.getElementById("modelUrl").value;
                    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;

                    fetch(url, {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json",
                            "x-goog-api-key": geminiApiKey
                        },
                        body: JSON.stringify({
                            contents: [{
                                parts: [{
                                    inline_data: {
                                        mime_type: "image/png",
                                        data: response.imageUrl.split(',')[1]
                                    }
                                }, {
                                    text: promptArea.value
                                }]
                            }],
                            generationConfig: {
                                thinkingConfig: {
                                    thinkingLevel: MAX_THINKING_LEVEL[modelId] || "HIGH"
                                }
                            }
                        })
                    })
                    .then(async res => {
                        if (!res.ok) {
                            let errorText = await res.text();
                            throw new Error(`HTTP ${res.status}: ${errorText}`);
                        }
                        return res.json();
                    })
                    .then(data => {
                        if (data.error) throw new Error(data.error.message);
                        answerArea.textContent = extractAnswer(data);
                    })
                    .catch(err => {
                        answerArea.textContent = "Помилка Gemini API: " + err.message;
                    });
                });
            });
        })
        .catch(() => {
            // Помилка завантаження API ключа вже оброблена в loadApiKey,
            // тут можна додати додаткову логіку, якщо потрібно.
            captureButton.disabled = true; // Блокуємо кнопку, якщо не вдалося завантажити ключ
        });
});