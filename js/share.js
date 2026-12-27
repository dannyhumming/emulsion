// Handing finished files to the phone: the iPhone's own share sheet, where Save Image and Save Video live.
const fingers = matchMedia('(pointer: coarse)').matches, nap = ms => new Promise(r => setTimeout(r, ms));
export const Share = {
  err: '',
  // is the last tap fresh enough to open the sheet without asking for another one?
  get warm() { return fingers && !!navigator.share && !!navigator.userActivation?.isActive; },
  // one sheet for all files. Returns 'shared', 'saved', 'declined', 'late' (the tap is too long ago) or 'failed'
  async files(list) {
    const files = list.map(([b, name]) => new File([b], name, { type: b.type || 'application/octet-stream' })); this.err = '';
    if (fingers && navigator.canShare?.({ files })) { try { await navigator.share({ files }); return 'shared'; } catch (e) { this.err = String(e?.message || e); return e?.name === 'AbortError' ? 'declined' : e?.name === 'NotAllowedError' ? 'late' : 'failed'; } }
    // a computer has no such sheet: an ordinary download
    try { for (const f of files) { const u = URL.createObjectURL(f), a = document.createElement('a'); a.href = u; a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); if (files.length > 1) await nap(350); } return 'saved'; } catch (e) { this.err = String(e?.message || e); return 'failed'; }
  },
  async text(text) {
    if (fingers && navigator.share) { try { await navigator.share({ text }); return 'shared'; } catch (e) { if (e?.name === 'AbortError') return 'declined'; } }
    try { await navigator.clipboard.writeText(text); return 'copied'; } catch (e) { return 'failed'; }
  },
};
