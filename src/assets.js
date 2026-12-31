const resources = JSON.parse(document.getElementById('resources').textContent);
const portableWorker = URL.createObjectURL(new Blob([resources.worker],{type:'text/javascript'}));
const portableIcon = name => resources.icons[name];
    const art = new Map();
    function imageURL(url) {
        if (!resources.images[url]) return '';
        if (!art.has(url)) {
            const bytes = Uint8Array.from(atob(resources.images[url].split(',')[1]),c=>c.charCodeAt(0));
            art.set(url, URL.createObjectURL(new Blob([bytes],{type:'image/webp'})));
        }
        return art.get(url);
    }
    function withPortraits(snapshot) {
        const copy = structuredClone(snapshot);
        for (const servant of [...copy.servants,...(copy.cnServants || [])]) {
            for (const form of Object.values(servant.diff)) form.img = imageURL(form.img);
        }
        for (const item of copy.craftEssences) item.img = imageURL(item.img);
        return copy;
    }
