import JsBarcode from 'jsbarcode';

export function barcodeSvg(value) {
  if (!value || !/^[\x20-\x7e]+$/.test(value)) return '';
  const result = {};
  try {
    JsBarcode(result, value, { format: 'CODE128' });
    const bits = result.encodings.map((encoding) => encoding.data).join('');
    const path = [...bits].map((bit, index) => bit === '1' ? `M${index + 10} 0h1v40h-1z` : '').join('');
    return `<svg class="barcode-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${bits.length + 20} 40" preserveAspectRatio="none" role="img" aria-label="Code 128 barcode"><rect width="100%" height="100%" fill="white"/><path d="${path}" fill="black"/></svg>`;
  } catch {
    return '';
  }
}
