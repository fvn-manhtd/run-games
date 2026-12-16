/** Dựng một phần tử từ chuỗi HTML. Chỉ dùng với nội dung của game, không có dữ liệu người dùng nhập. */
export function html(markup: string): HTMLElement {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstElementChild as HTMLElement;
}
export const $ = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string) => root.querySelector<T>(sel)!;

/** Chỉ ghi vào DOM khi nội dung thật sự đổi */
export function setText(el: HTMLElement, text: string) {
  if (el.textContent !== text) el.textContent = text;
}
export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
