import JSZip from 'jszip';
import { ExtractionResult } from '../types';
import {
  buildCapsuleJson,
  buildCapsuleMarkdown,
  buildFullTranscriptMarkdown,
  synthesizeCapsule,
} from './capsule-generator';

export interface ExportZipResult {
  filename: string;
  blob: Blob;
  sizeBytes: number;
}

/**
 * Compiles CAPSULE.md, FULL_TRANSCRIPT.md, and capsule.json into a single ZIP
 */
export async function createChatCapsuleZip(result: ExtractionResult): Promise<ExportZipResult> {
  const zip = new JSZip();

  // 1. Synthesize summary
  const summary = synthesizeCapsule(result);

  // 2. Generate markdown files
  const capsuleMd = buildCapsuleMarkdown(result, summary);
  const transcriptMd = buildFullTranscriptMarkdown(result);
  const capsuleJson = JSON.stringify(buildCapsuleJson(result, summary), null, 2);

  // 3. Add to ZIP
  zip.file('CAPSULE.md', capsuleMd);
  zip.file('FULL_TRANSCRIPT.md', transcriptMd);
  zip.file('capsule.json', capsuleJson);

  // 4. Generate Blob
  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const safeTitle = result.conversationTitle
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 30) || 'ChatCapsule';

  const filename = `${safeTitle}_Capsule.zip`;

  return {
    filename,
    blob,
    sizeBytes: blob.size,
  };
}

/**
 * Downloads a single text/json/markdown file client-side
 */
export function downloadSingleFile(content: string, filename: string, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mimeType });
  triggerDownload(blob, filename);
}

/**
 * Triggers a client-side file download
 */
export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 200);
}
