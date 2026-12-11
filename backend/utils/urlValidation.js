function isHttpUrl(value) {
    if (typeof value !== 'string' || !value.trim()) {
        return false;
    }

    try {
        const url = new URL(value.trim());
        return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
        return false;
    }
}

function normalizeOptionalHttpUrl(value) {
    if (typeof value !== 'string') {
        return null;
    }

    const trimmed = value.trim();
    if (!trimmed) {
        return '';
    }
    if (/^[/?#]/.test(trimmed)) {
        return null;
    }

    const protocolMatch = trimmed.match(/^([a-z][a-z\d+.-]*):/i);
    const isHostWithPort = /^[a-z\d.-]+:\d+(?:[/?#]|$)/i.test(trimmed)
        && trimmed.slice(0, trimmed.indexOf(':')).includes('.');
    const hasHttpProtocol = /^https?:\/\//i.test(trimmed);
    if (protocolMatch && !isHostWithPort && !hasHttpProtocol) {
        return null;
    }

    const candidate = hasHttpProtocol ? trimmed : `https://${trimmed}`;
    try {
        const url = new URL(candidate);
        if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) {
            return null;
        }
        return url.toString();
    } catch {
        return null;
    }
}

module.exports = { isHttpUrl, normalizeOptionalHttpUrl };
