export async function readFileText(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le'
    : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  let text: string;
  try {
    text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    throw new Error(`「${file.name}」无法解码为正文。请选择受支持的文档，或将文本另存为 UTF-8。`);
  }
  if (/[\u0000-\u0008\u000e-\u001f\u007f-\u009f]/u.test(text))
    throw new Error(`「${file.name}」含有二进制控制字符，无法可靠地作为正文比较。`);
  return text;
}
