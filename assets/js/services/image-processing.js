export const copyCanvas = (source, width, height) => {
    const output = document.createElement("canvas");
    output.width = Math.max(1, Math.round(width));
    output.height = Math.max(1, Math.round(height));
    const context = output.getContext("2d");
    if (!context) throw new Error("Canvas 2D indisponibil.");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(source, 0, 0, output.width, output.height);
    return output;
};

export const encodeCanvasWithinLimit = (sourceCanvas, options = {}) => {
    const {
        maxLength,
        initialQuality = .84,
        minimumQuality = .26,
        qualityStep = .08,
        shrinkFactor = .82,
        minimumWidth = 320,
        minimumHeight = 180,
        maxAttempts = 10,
        keepSquare = false,
    } = options;
    if (!Number.isFinite(maxLength) || maxLength <= 0) {
        throw new TypeError("maxLength trebuie să fie un număr pozitiv.");
    }

    let working = sourceCanvas;
    let best = "";
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        for (let quality = initialQuality; quality >= minimumQuality; quality -= qualityStep) {
            let dataUrl = working.toDataURL("image/webp", quality);
            if (!dataUrl.startsWith("data:image/webp")) {
                dataUrl = working.toDataURL("image/jpeg", quality);
            }
            if (!best || dataUrl.length < best.length) best = dataUrl;
            if (dataUrl.length <= maxLength) return dataUrl;
        }

        const nextWidth = Math.max(minimumWidth, Math.round(working.width * shrinkFactor));
        const nextHeight = keepSquare
            ? nextWidth
            : Math.max(minimumHeight, Math.round(working.height * shrinkFactor));
        if (nextWidth === working.width && nextHeight === working.height) break;
        working = copyCanvas(working, nextWidth, nextHeight);
    }
    return best;
};
