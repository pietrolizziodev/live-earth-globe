// A drawn sky, not a map of the real one: no image to download and nothing to load from disk.
export function starFaces(doc = document, size = 1024, perFace = 420, seed = 20261224) {
  let s = seed;
  const random = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
  return Object.fromEntries(['positiveX', 'negativeX', 'positiveY', 'negativeY', 'positiveZ', 'negativeZ'].map((face) => {
    const canvas = doc.createElement('canvas');
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d');
    g.fillStyle = '#000005';
    g.fillRect(0, 0, size, size);
    for (let i = 0; i < perFace; i++) {
      const light = random() ** 3;
      g.fillStyle = `hsla(${random() < 0.3 ? 30 : 215}, ${Math.round(random() * 45)}%, 88%, ${(0.18 + light * 0.82).toFixed(2)})`;
      g.beginPath();
      g.arc(random() * size, random() * size, 0.4 + light * 0.75, 0, Math.PI * 2);
      g.fill();
    }
    return [face, canvas];
  }));
}
