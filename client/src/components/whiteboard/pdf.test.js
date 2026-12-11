import { describe, it, expect } from 'vitest';
import { jpegToPdf, dataUrlToBytes } from './pdf';

const JPEG_8X8 = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD56ooopCP/2Q==';
const jpeg = dataUrlToBytes('data:image/jpeg;base64,' + JPEG_8X8);
const text = (bytes) => new TextDecoder('latin1').decode(bytes);

describe('jpegToPdf', () => {
  it('writes a valid single-page PDF sized to the image (1px = 0.75pt)', () => {
    const pdf = jpegToPdf(jpeg, 800, 400, 'Project Orion');
    const src = text(pdf);
    expect(src.startsWith('%PDF-1.4')).toBe(true);
    expect(src.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(src).toContain('/MediaBox [0 0 600 300]');
    expect(src).toContain('/Filter /DCTDecode');
    expect(src).toContain('/Width 800 /Height 400');
    expect(src).toContain('/Title (Project Orion)');
    expect(src.match(/\/Type \/Page /g)).toHaveLength(1);
  });

  it('has a correct cross-reference table (every object is where the table says)', () => {
    const pdf = jpegToPdf(jpeg, 100, 50);
    const src = text(pdf);
    const xrefAt = Number(src.match(/startxref\n(\d+)/)[1]);
    expect(src.slice(xrefAt, xrefAt + 4)).toBe('xref');
    const entries = [...src.slice(xrefAt).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
    expect(entries).toHaveLength(6);
    entries.forEach((offset, i) => expect(src.slice(offset, offset + 7)).toBe(`${i + 1} 0 obj`));
  });

  it('keeps the JPEG bytes intact and declares their exact length', () => {
    const pdf = jpegToPdf(jpeg, 8, 8);
    expect(text(pdf)).toContain(`/Length ${jpeg.length} >>`);
    let found = -1;
    outer: for (let i = 0; i < pdf.length - jpeg.length; i++) {
      for (let j = 0; j < 16; j++) if (pdf[i + j] !== jpeg[j]) continue outer;
      found = i;
      break;
    }
    expect(found).toBeGreaterThan(0);
    expect(Array.from(pdf.slice(found, found + jpeg.length))).toEqual(Array.from(jpeg));
  });

  it('cannot be broken by awkward titles (brackets, slashes, non-ASCII)', () => {
    const src = text(jpegToPdf(jpeg, 10, 10, 'Q1 (plan) \\ café 🚀'));
    expect(src).toContain('/Title (Q1 plan  caf )');
  });
});
