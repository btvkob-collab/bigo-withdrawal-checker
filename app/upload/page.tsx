'use client';

import {
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type CSSProperties,
} from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '../../lib/supabase/client';
import { createWorker } from 'tesseract.js';

type WithdrawalStatus =
  | 'pending'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'unknown';

type FormData = {
  bigo_id: string;
  beans: string;
  amount: string;
  currency: string;
  agency_code: string;
  bank_name: string;
  withdrawal_date: string;
  withdrawal_time: string;
  status: WithdrawalStatus;
};

type ParsedData = Partial<FormData>;

const initialForm: FormData = {
  bigo_id: '',
  beans: '',
  amount: '',
  currency: 'USD',
  agency_code: '',
  bank_name: '',
  withdrawal_date: '',
  withdrawal_time: '',
  status: 'unknown',
};

const styles: Record<string, CSSProperties> = {
  page: {
    minHeight: '100vh',
    background: '#f4f6fa',
    padding: '24px 16px 50px',
    color: '#172033',
    fontFamily: 'Arial, "Noto Sans Thai", sans-serif',
  },
  container: {
    maxWidth: 1100,
    margin: '0 auto',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    flexWrap: 'wrap',
    marginBottom: 24,
  },
  brand: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
  },
  logo: {
    width: 48,
    height: 48,
    borderRadius: 13,
    background: '#2563eb',
    color: '#fff',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 22,
    fontWeight: 900,
  },
  title: {
    fontSize: 25,
    fontWeight: 800,
    margin: 0,
  },
  subtitle: {
    color: '#64748b',
    marginTop: 6,
    fontSize: 13,
  },
  statusPill: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 7,
    padding: '8px 12px',
    borderRadius: 30,
    background: '#dcfce7',
    color: '#166534',
    fontSize: 12,
    fontWeight: 700,
  },
  button: {
    border: 0,
    borderRadius: 9,
    padding: '11px 17px',
    fontSize: 14,
    fontWeight: 700,
    cursor: 'pointer',
  },
  primaryButton: {
    background: '#2563eb',
    color: '#fff',
  },
  secondaryButton: {
    background: '#e2e8f0',
    color: '#172033',
  },
  card: {
    background: '#fff',
    border: '1px solid #e5eaf1',
    borderRadius: 14,
    padding: 22,
    marginBottom: 20,
    boxShadow: '0 3px 12px rgba(15, 23, 42, 0.04)',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 800,
    margin: '0 0 7px',
  },
  sectionSubtitle: {
    color: '#64748b',
    fontSize: 13,
    margin: '0 0 18px',
  },
  uploadArea: {
    border: '2px dashed #cbd5e1',
    borderRadius: 12,
    padding: '30px 16px',
    textAlign: 'center',
    background: '#f8fafc',
    cursor: 'pointer',
  },
  fieldGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: 16,
  },
  field: {
    display: 'flex',
    flexDirection: 'column',
    gap: 7,
  },
  label: {
    fontSize: 13,
    fontWeight: 700,
    color: '#475569',
  },
  input: {
    width: '100%',
    boxSizing: 'border-box',
    border: '1px solid #cbd5e1',
    borderRadius: 8,
    padding: '11px 12px',
    fontSize: 14,
    color: '#172033',
    background: '#fff',
    outlineColor: '#2563eb',
  },
  message: {
    borderRadius: 9,
    padding: 13,
    marginBottom: 16,
    fontSize: 14,
    lineHeight: 1.6,
  },
  preview: {
    display: 'block',
    maxWidth: '100%',
    maxHeight: 430,
    margin: '18px auto 0',
    borderRadius: 10,
    objectFit: 'contain',
  },
  muted: {
    color: '#64748b',
    fontSize: 13,
    lineHeight: 1.6,
  },
  textArea: {
    width: '100%',
    minHeight: 130,
    boxSizing: 'border-box',
    border: '1px solid #cbd5e1',
    borderRadius: 8,
    padding: 12,
    fontSize: 12,
    fontFamily: 'monospace',
    resize: 'vertical',
  },
  buttonRow: {
    marginTop: 18,
    display: 'flex',
    gap: 10,
    flexWrap: 'wrap',
  },
  fullButton: {
    width: '100%',
    marginTop: 18,
  },
  warning: {
    background: '#fff7ed',
    border: '1px solid #fed7aa',
    color: '#9a3412',
    borderRadius: 9,
    padding: 13,
    marginTop: 16,
    fontSize: 13,
    lineHeight: 1.7,
  },
  info: {
    background: '#eff6ff',
    border: '1px solid #bfdbfe',
    color: '#1e40af',
    borderRadius: 9,
    padding: 13,
    marginTop: 16,
    fontSize: 13,
    lineHeight: 1.7,
  },
  previewActions: {
    display: 'flex',
    justifyContent: 'center',
    gap: 8,
    marginTop: 12,
    flexWrap: 'wrap',
  },
};

function normalizeOCR(text: string): string {
  return text
    .normalize('NFC')
    .replace(/\r/g, '\n')
    .replace(/[๐-๙]/g, (digit) => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(digit)))
    .replace(/ํา/g, 'ำ')
    .replace(/คํา/g, 'คำ')
    .replace(/[＄﹩]/g, '$');
}

function compactOCR(text: string): string {
  return normalizeOCR(text).replace(/\s+/g, '');
}

function normalizeThaiForStatus(text: string): string {
  return compactOCR(text).replace(/[่้๊๋์ๆฯ。、,.:;!?'"]/g, '');
}

function levenshtein(a: string, b: string): number {
  const matrix: number[][] = [];

  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }

  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + (a[j - 1] === b[i - 1] ? 0 : 1)
      );
    }
  }

  return matrix[b.length][a.length];
}

function fuzzyPhraseMatch(
  source: string,
  phrase: string,
  allowedErrors = 3
): boolean {
  const target = normalizeThaiForStatus(phrase);

  if (!target || !source) return false;
  if (source.includes(target)) return true;

  const minLength = Math.max(1, target.length - allowedErrors);
  const maxLength = target.length + allowedErrors;

  for (let length = minLength; length <= maxLength; length++) {
    for (let start = 0; start <= source.length - length; start++) {
      const part = source.slice(start, start + length);

      if (levenshtein(part, target) <= allowedErrors) {
        return true;
      }
    }
  }

  return false;
}

function detectStatus(text: string): WithdrawalStatus {
  const normalized = normalizeOCR(text);
  const compact = normalizeThaiForStatus(text);

  if (!compact) return 'unknown';

  const failedPhrases = [
    'คำสั่งซื้อล้มเหลว',
    'การถอนเงินล้มเหลว',
    'ถอนเงินไม่สำเร็จ',
    'failed',
    'rejected',
  ];

  const cancelledPhrases = [
    'ยกเลิกคำสั่งซื้อ',
    'คำสั่งซื้อถูกยกเลิก',
    'cancelled',
    'canceled',
  ];

  const pendingPhrases = [
    'กำลังดำเนินการ',
    'อยู่ระหว่างดำเนินการ',
    'รอดำเนินการ',
    'processing',
    'pending',
  ];

  if (failedPhrases.some((p) => fuzzyPhraseMatch(compact, p, 3))) {
    return 'failed';
  }

  if (cancelledPhrases.some((p) => fuzzyPhraseMatch(compact, p, 3))) {
    return 'cancelled';
  }

  if (pendingPhrases.some((p) => fuzzyPhraseMatch(compact, p, 3))) {
    return 'pending';
  }

  const hasOrder =
    compact.includes(normalizeThaiForStatus('คำสั่งซื้อ')) ||
    fuzzyPhraseMatch(compact, 'คำสั่งซื้อ', 2);

  const hasComplete =
    compact.includes(normalizeThaiForStatus('เสร็จสมบูรณ์')) ||
    fuzzyPhraseMatch(compact, 'เสร็จสมบูรณ์', 3);

  if (hasOrder && hasComplete) {
    return 'completed';
  }

  if (
    fuzzyPhraseMatch(compact, 'ถอนเงินสำเร็จ', 2) &&
    !compact.includes('ไม่สำเร็จ')
  ) {
    return 'completed';
  }

  if (/\bcompleted\b/i.test(normalized)) {
    return 'completed';
  }

  return 'unknown';
}

function cleanBigoId(value: string): string {
  return value
    .replace(/\s+/g, '')
    .replace(/[^a-zA-Z0-9_]/g, '')
    .trim();
}

/**
 * อ่าน BIGO ID จากป้ายกำกับที่ระบุชัดเจนเท่านั้น
 * รองรับ:
 * - Withdraw account 11137900Dej
 * - Withdraw account: 11137900Dej
 * - Withdraw account
 *   11137900Dej
 * - ถอนบัญชี 11137900Dej
 *
 * ไม่ใช้คำว่า AuthorizedRechargeReseller เป็น BIGO ID
 * และไม่ค้นหาคำว่า ID แบบกว้าง ๆ เพื่อป้องกันการอ่านผิด
 */
function extractBigoId(text: string): string {
  const lines = normalizeOCR(text).split('\n');

  const labels = ['withdrawaccount', 'ถอนบัญชี'];

  // ลำดับแรก: ตรวจป้ายกำกับและค่าที่อยู่บรรทัดเดียวกัน
  for (let i = 0; i < lines.length; i++) {
    const compactLine = compactOCR(lines[i]).toLowerCase();

    for (const label of labels) {
      const labelIndex = compactLine.indexOf(label);

      if (labelIndex === -1) continue;

      const afterLabel = compactLine.slice(labelIndex + label.length);

      const match = afterLabel.match(/^[^a-zA-Z0-9_]*([a-zA-Z0-9_]{5,})/);

      if (match) {
        return cleanBigoId(match[1]);
      }

      // กรณี BIGO ID อยู่บรรทัดถัดไป
      for (let nextIndex = i + 1; nextIndex < lines.length; nextIndex++) {
        const nextLine = compactOCR(lines[nextIndex]);

        if (!nextLine) continue;

        // หยุดเมื่อพบป้ายกำกับอื่นก่อนเจอค่า
        const nextLower = nextLine.toLowerCase();

        const hasAnotherLabel = labels.some((otherLabel) =>
          nextLower.includes(otherLabel.toLowerCase())
        );

        if (hasAnotherLabel) break;

        const nextMatch = nextLine.match(/^[^a-zA-Z0-9_]*([a-zA-Z0-9_]{5,})/);

        if (nextMatch) {
          return cleanBigoId(nextMatch[1]);
        }

        // ถ้าบรรทัดมีข้อความอื่น ไม่ข้ามไปอ่านค่าจากบรรทัดถัด ๆ ไป
        break;
      }
    }
  }

  // สำรอง: รองรับข้อความที่เขียน BIGO ID โดยตรงเท่านั้น
  // ไม่ใช้ regex แบบกว้างที่จับคำว่า ID เดี่ยว ๆ
  for (const line of lines) {
    const compactLine = compactOCR(line);

    const match = compactLine.match(/BIGOID[:：=#-]*([a-zA-Z0-9_]{5,})/i);

    if (match) {
      return cleanBigoId(match[1]);
    }
  }

  return '';
}

function extractNumberAfterLabel(
  text: string,
  labels: string[],
  searchLength = 70
): string {
  const compact = compactOCR(text);

  for (const label of labels) {
    const compactLabel = compactOCR(label);
    const index = compact.indexOf(compactLabel);

    if (index === -1) continue;

    const afterLabel = compact.slice(
      index + compactLabel.length,
      index + compactLabel.length + searchLength
    );

    const match = afterLabel.match(/([0-9][0-9,]*)/);

    if (match) {
      return match[1].replace(/,/g, '');
    }
  }

  return '';
}

function extractBeans(text: string): string {
  const labeled = extractNumberAfterLabel(text, [
    'ถอนถั่ว',
    'จำนวนถั่ว',
    'beans',
  ]);

  if (labeled) return labeled;

  const lines = normalizeOCR(text).split('\n');

  for (let i = 0; i < lines.length; i++) {
    const compactLine = compactOCR(lines[i]);

    if (compactLine.includes('ถอน')) {
      const numbers = compactLine.match(/[0-9][0-9,]*/g);

      if (numbers?.length) {
        const candidate = numbers[numbers.length - 1].replace(/,/g, '');

        if (candidate.length >= 3) return candidate;
      }

      const nextLine = compactOCR(lines[i + 1] || '');
      const nextNumbers = nextLine.match(/[0-9][0-9,]*/g);

      if (nextNumbers?.length) {
        return nextNumbers[nextNumbers.length - 1].replace(/,/g, '');
      }
    }
  }

  return '';
}

function normalizeAmount(value: string): string {
  let amount = value.replace(/,/g, '');

  // รองรับกรณี OCR อ่าน $33.00 เป็น 833.00
  if (/^8\d{2,}\.\d{2}$/.test(amount)) {
    amount = amount.slice(1);
  }

  return amount;
}

function extractAmount(text: string): string {
  const lines = normalizeOCR(text).split('\n');

  const amountLabels = [
    'จำนวนเงินที่ต้องจ่าย',
    'จำนวนเงินที่ต้องชำระ',
    'จำนวนเงิน',
    'amount',
  ];

  for (let i = 0; i < lines.length; i++) {
    const compactLine = compactOCR(lines[i]);

    const hasLabel = amountLabels.some((label) =>
      compactLine.includes(compactOCR(label))
    );

    if (!hasLabel) continue;

    const searchLines = [lines[i], lines[i + 1] || ''];

    for (const line of searchLines) {
      const matches = [...line.matchAll(/(\d[\d,]*\.\d{1,2})(?!\d)/g)];

      if (matches.length > 0) {
        return normalizeAmount(matches[matches.length - 1][1]);
      }
    }
  }

  const compact = compactOCR(text);
  const decimalMatches = [...compact.matchAll(/(\d[\d,]*\.\d{1,2})(?!\d)/g)];

  for (const match of decimalMatches) {
    const value = match[1].replace(/,/g, '');

    if (/^20\d{2}\./.test(value)) continue;

    return normalizeAmount(value);
  }

  return '';
}

function extractWithdrawalDate(text: string): string {
  const compact = compactOCR(text);

  const isoMatch = compact.match(/(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})/);

  if (isoMatch) {
    return [
      isoMatch[1],
      isoMatch[2].padStart(2, '0'),
      isoMatch[3].padStart(2, '0'),
    ].join('-');
  }

  const reverseMatch = compact.match(/(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})/);

  if (reverseMatch) {
    return [
      reverseMatch[3],
      reverseMatch[2].padStart(2, '0'),
      reverseMatch[1].padStart(2, '0'),
    ].join('-');
  }

  return '';
}

function extractWithdrawalTime(text: string): string {
  const compact = compactOCR(text);
  const timeLabel = compactOCR('เวลาเติมเงิน');
  const labelIndex = compact.indexOf(timeLabel);

  if (labelIndex !== -1) {
    const afterLabel = compact.slice(
      labelIndex + timeLabel.length,
      labelIndex + timeLabel.length + 100
    );

    const match = afterLabel.match(
      /(?:^|[^\d])([01]?\d|2[0-3]):([0-5]\d):([0-5]\d)(?!\d)/
    );

    if (match) {
      return [match[1].padStart(2, '0'), match[2], match[3]].join(':');
    }
  }

  const normalized = normalizeOCR(text);

  const dateAndTime = normalized.match(
    /20\d{2}[-/.]\d{1,2}[-/.]\d{1,2}[\s\S]{0,40}?([01]?\d|2[0-3]):([0-5]\d):([0-5]\d)/
  );

  if (dateAndTime) {
    return [
      dateAndTime[1].padStart(2, '0'),
      dateAndTime[2],
      dateAndTime[3],
    ].join(':');
  }

  return '';
}

function extractAgencyCandidates(text: string): string[] {
  // สำคัญ: อย่าลบช่องว่างก่อนดึงรหัส Agency
  // เพราะ OCR อาจอ่านตัวเลข/ตัวอักษรจากโลโก้ที่อยู่ถัดจากรหัสมาติดกัน
  // ตัวอย่าง "@dipe36 6" ต้องได้ @dipe36 ไม่ใช่ @dipe366
  const normalized = normalizeOCR(text);
  const matches = normalized.match(/@[a-zA-Z0-9\_.-]+/g) || [];

  return [...new Set(matches.map((value) => value.trim()).filter(Boolean))];
}

function normalizeAgencyCode(value: string): string {
  const cleaned = value.trim().replace(/\s+/g, '').toLowerCase();

  return cleaned.startsWith('@') ? cleaned : `@${cleaned}`;
}

function resolveAgencyCode(
  text: string,
  topText: string,
  _knownAgencyCodes: string[]
): string {
  // ให้ผล OCR จากภาพเต็มมีลำดับความสำคัญก่อนภาพที่ crop ส่วนบน
  // ไม่ให้ฐานข้อมูลเปลี่ยน @dipe36 เป็น @dipe361 เพียงเพราะมีรหัสนั้นอยู่ในตาราง
  const fullImageCandidates = extractAgencyCandidates(text);

  if (fullImageCandidates.length > 0) return fullImageCandidates[0];

  const topImageCandidates = extractAgencyCandidates(topText);

  if (topImageCandidates.length > 0) return topImageCandidates[0];

  return '';
}

function parseOCR(
  text: string,
  topText: string,
  knownAgencyCodes: string[] = []
): ParsedData {
  const result: ParsedData = {};
  const combinedText = `${topText}\n${text}`;

  // ให้ความสำคัญกับ BIGO ID ที่อ่านได้จากภาพเต็มก่อน
  // หากภาพเต็มอ่านไม่ได้ จึงลองอ่านข้อความจากภาพส่วนบน
  const bigoId = extractBigoId(text) || extractBigoId(topText);

  if (bigoId) result.bigo_id = bigoId;

  const beans = extractBeans(text);

  if (beans) result.beans = beans;

  const amount = extractAmount(text);

  if (amount) result.amount = amount;

  // BIGO withdrawal amounts in this system are always recorded in USD.
  // Do not let OCR misread a symbol or nearby bank text as another currency.
  result.currency = 'USD';

  const agencyCode = resolveAgencyCode(text, topText, knownAgencyCodes);

  if (agencyCode) {
    result.agency_code = agencyCode;
  }

  const bankNames = [
    'KASIKORNBANK PUBLIC COMPANY LIMITED',
    'KASIKORNBANK',
    'KBANK',
    'BCEL',
    'JDB',
    'LDB',
    'APB',
    'BANGKOK BANK',
    'SCB',
    'KTB',
  ];

  const upperText = normalizeOCR(text).toUpperCase();

  for (const bank of bankNames) {
    if (upperText.includes(bank)) {
      result.bank_name =
        bank === 'KASIKORNBANK PUBLIC COMPANY LIMITED' ? 'KASIKORNBANK' : bank;
      break;
    }
  }

  const date = extractWithdrawalDate(text);

  if (date) result.withdrawal_date = date;

  const time = extractWithdrawalTime(text);

  if (time) result.withdrawal_time = time;

  result.status = detectStatus(combinedText);

  return result;
}

async function createTopImage(file: File): Promise<Blob> {
  const imageUrl = URL.createObjectURL(file);

  try {
    const image = new Image();

    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('ไม่สามารถเปิดรูปภาพได้'));
      image.src = imageUrl;
    });

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');

    if (!context) {
      throw new Error('ไม่สามารถประมวลผลรูปภาพได้');
    }

    const cropHeight = Math.floor(image.height * 0.75);
    const scale = 3;

    canvas.width = image.width * scale;
    canvas.height = cropHeight * scale;

    context.drawImage(
      image,
      0,
      0,
      image.width,
      cropHeight,
      0,
      0,
      canvas.width,
      canvas.height
    );

    const imageData = context.getImageData(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < imageData.data.length; i += 4) {
      const gray =
        imageData.data[i] * 0.299 +
        imageData.data[i + 1] * 0.587 +
        imageData.data[i + 2] * 0.114;

      const contrast = Math.max(0, Math.min(255, (gray - 128) * 1.5 + 128));

      imageData.data[i] = contrast;
      imageData.data[i + 1] = contrast;
      imageData.data[i + 2] = contrast;
    }

    context.putImageData(imageData, 0, 0);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('ไม่สามารถสร้างภาพสำหรับ OCR ได้'));
      }, 'image/png');
    });
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

async function createFileHash(file: File): Promise<string> {
  const fileBuffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', fileBuffer);

  return Array.from(new Uint8Array(hashBuffer))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export default function UploadPage() {
  const router = useRouter();
  const supabase = createClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [form, setForm] = useState<FormData>(initialForm);
  const [ocrText, setOcrText] = useState('');
  const [topOcrText, setTopOcrText] = useState('');
  const [loadingOCR, setLoadingOCR] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  function updateField<K extends keyof FormData>(key: K, value: FormData[K]) {
    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));
  }

  function selectFile(selectedFile?: File) {
    if (!selectedFile) return;

    if (!selectedFile.type.startsWith('image/')) {
      setError('กรุณาเลือกไฟล์รูปภาพเท่านั้น');
      return;
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }

    setFile(selectedFile);
    setPreviewUrl(URL.createObjectURL(selectedFile));
    setForm(initialForm);
    setOcrText('');
    setTopOcrText('');
    setError('');
    setMessage('');
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    selectFile(event.target.files?.[0]);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    selectFile(event.dataTransfer.files?.[0]);
  }

  function clearFile() {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }

    setFile(null);
    setPreviewUrl('');
    setForm(initialForm);
    setOcrText('');
    setTopOcrText('');
    setError('');
    setMessage('');

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  async function runOCR() {
    if (!file) {
      setError('กรุณาเลือกรูปสลิปก่อน');
      return;
    }

    setLoadingOCR(true);
    setError('');
    setMessage('กำลังอ่านข้อมูลจากรูปสลิป กรุณารอสักครู่...');

    let worker: Awaited<ReturnType<typeof createWorker>> | null = null;

    try {
      worker = await createWorker('eng+tha');

      const topImage = await createTopImage(file);
      const topResult = await worker.recognize(topImage);
      const fullResult = await worker.recognize(file);

      const topText = topResult.data.text || '';
      const fullText = fullResult.data.text || '';

      setTopOcrText(topText);
      setOcrText(fullText);

      // โหลด Agency ที่เปิดใช้งาน เพื่อช่วยแก้ OCR ที่อ่านตัวเลขเกินท้ายรหัส
      // โดยจะปรับเฉพาะเมื่อมีรหัสที่ตรงกันเพียงรายการเดียวในฐานข้อมูล
      let knownAgencyCodes: string[] = [];

      const { data: agencyRows, error: agencyLookupError } = await supabase
        .from('agencies')
        .select('agency_code')
        .eq('is_active', true);

      if (agencyLookupError) {
        console.warn('Agency lookup warning:', agencyLookupError);
      } else {
        knownAgencyCodes = (agencyRows || [])
          .map((row: { agency_code: string | null }) => row.agency_code || '')
          .filter(Boolean);
      }

      const parsed = parseOCR(fullText, topText, knownAgencyCodes);

      setForm((previous) => ({
        ...previous,
        ...Object.fromEntries(
          Object.entries(parsed).filter(
            ([, value]) => value !== undefined && value !== ''
          )
        ),
      }));

      setMessage(
        parsed.status && parsed.status !== 'unknown'
          ? 'อ่านข้อมูลเสร็จแล้ว กรุณาตรวจสอบทุกช่องก่อนบันทึก'
          : 'อ่านข้อมูลเสร็จแล้ว แต่ยังไม่พบสถานะที่ชัดเจน กรุณาตรวจสอบสถานะด้วยตนเอง'
      );
    } catch (err) {
      console.error('OCR error:', err);

      setError(
        err instanceof Error ? err.message : 'เกิดข้อผิดพลาดขณะอ่าน OCR'
      );

      setMessage('');
    } finally {
      if (worker) {
        await worker.terminate();
      }

      setLoadingOCR(false);
    }
  }

  async function saveRecord() {
    setError('');
    setMessage('');

    if (!file) {
      setError('กรุณาเลือกรูปสลิปก่อนบันทึก');
      return;
    }

    if (!form.bigo_id.trim()) {
      setError('กรุณากรอก BIGO ID');
      return;
    }

    if (!form.withdrawal_date || !form.withdrawal_time) {
      setError('กรุณาตรวจสอบวันที่และเวลาถอนเงิน');
      return;
    }

    if (form.beans && (!/^\d+$/.test(form.beans) || Number(form.beans) < 0)) {
      setError('จำนวน Beans ไม่ถูกต้อง');
      return;
    }

    if (
      form.amount &&
      (!/^\d+(\.\d{1,2})?$/.test(form.amount) || Number(form.amount) < 0)
    ) {
      setError('จำนวนเงินไม่ถูกต้อง');
      return;
    }

    setSaving(true);

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error('กรุณาเข้าสู่ระบบ Admin ก่อนบันทึก');
      }

      const { data: admin, error: adminError } = await supabase
        .from('admin_profiles')
        .select('is_admin')
        .eq('id', user.id)
        .maybeSingle();

      if (adminError) throw adminError;

      if (!admin?.is_admin) {
        throw new Error('บัญชีนี้ไม่มีสิทธิ์ Admin');
      }

      const withdrawalAt = new Date(
        `${form.withdrawal_date}T${form.withdrawal_time}`
      );

      if (Number.isNaN(withdrawalAt.getTime())) {
        throw new Error('วันที่หรือเวลาไม่ถูกต้อง');
      }

      const withdrawalAtISO = withdrawalAt.toISOString();
      const slipHash = await createFileHash(file);

      // ตรวจหารูปสลิปเดิมด้วย SHA-256 ก่อน
      const { data: hashDuplicate, error: hashError } = await supabase
        .from('withdrawal_records')
        .select('id, duplicate_count, status')
        .eq('slip_hash', slipHash)
        .limit(1)
        .maybeSingle();

      if (hashError) throw hashError;

      let existing = hashDuplicate;

      // ถ้าไม่พบรูปเดิม ให้ตรวจ BIGO ID และเวลาใกล้เคียงกัน
      if (!existing) {
        const rangeStart = new Date(
          withdrawalAt.getTime() - 2 * 60 * 1000
        ).toISOString();

        const rangeEnd = new Date(
          withdrawalAt.getTime() + 2 * 60 * 1000
        ).toISOString();

        const { data: candidates, error: duplicateError } = await supabase
          .from('withdrawal_records')
          .select('id, duplicate_count, status, amount, beans')
          .eq('bigo_id', form.bigo_id.trim())
          .gte('withdrawal_at', rangeStart)
          .lte('withdrawal_at', rangeEnd)
          .limit(10);

        if (duplicateError) throw duplicateError;

        existing =
          candidates?.find((record) => {
            const amountMatches =
              !form.amount ||
              record.amount === null ||
              Number(record.amount) === Number(form.amount);

            const beansMatches =
              !form.beans ||
              record.beans === null ||
              Number(record.beans) === Number(form.beans);

            return amountMatches && beansMatches;
          }) || null;
      }

      if (existing) {
        const updateData: {
          duplicate_count: number;
          last_seen_at: string;
          currency: string;
          status?: WithdrawalStatus;
        } = {
          duplicate_count: (existing.duplicate_count || 0) + 1,
          last_seen_at: new Date().toISOString(),
          currency: 'USD',
        };

        if (form.status !== 'unknown' && form.status !== existing.status) {
          updateData.status = form.status;
        }

        const { error: updateError } = await supabase
          .from('withdrawal_records')
          .update(updateData)
          .eq('id', existing.id);

        if (updateError) throw updateError;

        setMessage(
          'พบรายการซ้ำแล้ว ระบบเพิ่มจำนวนครั้งที่พบรายการเดิมเรียบร้อย'
        );

        return;
      }

      // อัปโหลดรูปสลิปไปยัง Supabase Storage
      const rawExtension = file.name.split('.').pop()?.toLowerCase() || 'jpg';

      const fileExtension = rawExtension.replace(/[^a-z0-9]/g, '') || 'jpg';

      const filePath = `${
        user.id
      }/${Date.now()}-${crypto.randomUUID()}.${fileExtension}`;

      const { error: uploadError } = await supabase.storage
        .from('bigo-slips')
        .upload(filePath, file, {
          cacheControl: '3600',
          upsert: false,
          contentType: file.type,
        });

      if (uploadError) throw uploadError;

      const insertData = {
        bigo_id: form.bigo_id.trim(),
        withdrawal_at: withdrawalAtISO,
        beans: form.beans ? Number(form.beans) : null,
        amount: form.amount ? Number(form.amount) : null,
        currency: 'USD',
        agency_code: form.agency_code || null,
        bank_name: form.bank_name || null,
        status: form.status,
        slip_path: filePath,
        slip_hash: slipHash,
        ocr_raw_text: ocrText || null,
        ocr_confidence: null,
        duplicate_count: 0,
        last_seen_at: new Date().toISOString(),
      };

      const { error: insertError } = await supabase
        .from('withdrawal_records')
        .insert(insertData);

      if (insertError) {
        await supabase.storage.from('bigo-slips').remove([filePath]);
        throw insertError;
      }

      // ล้างรูปและข้อมูลก่อน แล้วจึงแสดงข้อความสำเร็จ
      clearFile();
      setMessage('บันทึกข้อมูลสลิปเรียบร้อยแล้ว');
    } catch (err) {
      console.error('Save error:', err);

      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลได้');
    } finally {
      setSaving(false);
    }
  }

  const hasAuditWarning =
    form.status === 'unknown' ||
    !form.withdrawal_date ||
    !form.withdrawal_time ||
    !form.bigo_id ||
    !form.amount ||
    !form.beans;

  return (
    <main style={styles.page}>
      <div style={styles.container}>
        <header style={styles.header}>
          <div style={styles.brand}>
            <div style={styles.logo}>B</div>
            <div>
              <h1 style={styles.title}>BIGO Slip Checker</h1>
              <p style={styles.subtitle}>
                ระบบตรวจสอบสลิปถอนถั่วอัตโนมัติด้วย OCR
              </p>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <span style={styles.statusPill}>
              <span>●</span> AI OCR พร้อมใช้งาน
            </span>

            <button
              type="button"
              style={{
                ...styles.button,
                ...styles.secondaryButton,
              }}
              onClick={() => router.push('/')}
            >
              กลับหน้า Dashboard
            </button>
          </div>
        </header>

        {error && (
          <div
            style={{
              ...styles.message,
              background: '#fee2e2',
              color: '#991b1b',
              border: '1px solid #fecaca',
            }}
          >
            {error}
          </div>
        )}

        {message && (
          <div
            style={{
              ...styles.message,
              background: '#dcfce7',
              color: '#166534',
              border: '1px solid #bbf7d0',
            }}
          >
            {message}
          </div>
        )}

        <section style={styles.card}>
          <h2 style={styles.sectionTitle}>1. อัปโหลดรูปสลิป</h2>
          <p style={styles.sectionSubtitle}>
            เลือกรูปภาพสลิปถอนถั่ว BIGO หรือลากไฟล์มาวางในพื้นที่ด้านล่าง
          </p>

          <div
            style={{
              ...styles.uploadArea,
              borderColor: dragging ? '#2563eb' : '#cbd5e1',
              background: dragging ? '#eff6ff' : '#f8fafc',
            }}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            <div style={{ fontSize: 38, marginBottom: 10 }}>📄</div>

            <p style={{ margin: 0, fontWeight: 800 }}>
              {file ? file.name : 'คลิกเพื่อเลือกรูปภาพ หรือวางไฟล์ที่นี่'}
            </p>

            <p style={styles.muted}>รองรับ JPG, PNG และรูปภาพจากโทรศัพท์</p>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              style={{ display: 'none' }}
            />

            {previewUrl && (
              <img
                src={previewUrl}
                alt="Withdrawal slip preview"
                style={styles.preview}
                onClick={(event) => event.stopPropagation()}
              />
            )}
          </div>

          {file && (
            <div style={styles.previewActions}>
              <button
                type="button"
                style={{
                  ...styles.button,
                  ...styles.secondaryButton,
                }}
                onClick={clearFile}
              >
                ลบรูปภาพ
              </button>
            </div>
          )}

          <div style={styles.buttonRow}>
            <button
              type="button"
              style={{
                ...styles.button,
                ...styles.primaryButton,
                opacity: !file || loadingOCR ? 0.6 : 1,
              }}
              onClick={runOCR}
              disabled={!file || loadingOCR}
            >
              {loadingOCR ? 'กำลังอ่าน OCR...' : '🔍 เริ่มอ่านข้อมูล OCR'}
            </button>

            <button
              type="button"
              style={{
                ...styles.button,
                ...styles.secondaryButton,
              }}
              onClick={clearFile}
            >
              ล้างข้อมูลทั้งหมด
            </button>
          </div>
        </section>

        <section style={styles.card}>
          <h2 style={styles.sectionTitle}>2. ตรวจสอบข้อมูลก่อนบันทึก</h2>

          <p style={styles.sectionSubtitle}>
            กรุณาตรวจสอบข้อมูลที่ OCR อ่านได้ทุกช่องก่อนกดบันทึก
          </p>

          <div style={styles.fieldGrid}>
            <label style={styles.field}>
              <span style={styles.label}>BIGO ID *</span>
              <input
                style={styles.input}
                value={form.bigo_id}
                onChange={(e) => updateField('bigo_id', e.target.value)}
                placeholder="เช่น Asw_Bouangern"
              />
            </label>

            <label style={styles.field}>
              <span style={styles.label}>Beans</span>
              <input
                style={styles.input}
                type="number"
                value={form.beans}
                onChange={(e) => updateField('beans', e.target.value)}
                placeholder="เช่น 31290"
              />
            </label>

            <label style={styles.field}>
              <span style={styles.label}>Amount</span>
              <input
                style={styles.input}
                type="number"
                step="0.01"
                value={form.amount}
                onChange={(e) => updateField('amount', e.target.value)}
                placeholder="เช่น 149.00"
              />
            </label>

            <label style={styles.field}>
              <span style={styles.label}>Currency</span>
              <input style={styles.input} value="USD" readOnly />
            </label>

            <label style={styles.field}>
              <span style={styles.label}>Agency</span>
              <input
                style={styles.input}
                value={form.agency_code}
                onChange={(e) => updateField('agency_code', e.target.value)}
                placeholder="เช่น @dipe36"
              />
            </label>

            <label style={styles.field}>
              <span style={styles.label}>Bank</span>
              <input
                style={styles.input}
                value={form.bank_name}
                onChange={(e) => updateField('bank_name', e.target.value)}
                placeholder="เช่น KASIKORNBANK"
              />
            </label>

            <label style={styles.field}>
              <span style={styles.label}>Withdrawal Date *</span>
              <input
                style={styles.input}
                type="date"
                value={form.withdrawal_date}
                onChange={(e) => updateField('withdrawal_date', e.target.value)}
              />
            </label>

            <label style={styles.field}>
              <span style={styles.label}>Withdrawal Time *</span>
              <input
                style={styles.input}
                type="time"
                step="1"
                value={form.withdrawal_time}
                onChange={(e) => updateField('withdrawal_time', e.target.value)}
              />
            </label>

            <label style={styles.field}>
              <span style={styles.label}>Status</span>
              <select
                style={styles.input}
                value={form.status}
                onChange={(e) =>
                  updateField('status', e.target.value as WithdrawalStatus)
                }
              >
                <option value="unknown">Unknown / ตรวจสอบเอง</option>
                <option value="pending">Pending</option>
                <option value="completed">Completed</option>
                <option value="failed">Failed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </label>
          </div>

          {hasAuditWarning ? (
            <div style={styles.warning}>
              <strong>⚠️ กรุณาตรวจสอบข้อมูล</strong>
              <br />
              {form.status === 'unknown' &&
                'ยังไม่พบสถานะที่ชัดเจนจาก OCR กรุณาตรวจสอบ Status ด้วยตนเอง '}
              {!form.bigo_id && 'ยังไม่มี BIGO ID '}
              {!form.beans && 'ยังไม่มีจำนวน Beans '}
              {!form.amount && 'ยังไม่มี Amount '}
              {!form.withdrawal_date && 'ยังไม่มีวันที่ถอน '}
              {!form.withdrawal_time && 'ยังไม่มีเวลาถอน '}
            </div>
          ) : (
            <div style={styles.info}>
              ข้อมูลหลักครบแล้ว กรุณาตรวจสอบความถูกต้องกับรูปสลิปอีกครั้ง
            </div>
          )}

          <p style={{ ...styles.muted, marginTop: 16 }}>
            หมายเหตุ: สถานะ Completed หมายถึงสถานะคำสั่งซื้อที่อ่านได้จาก BIGO
            เท่านั้น ไม่ใช่หลักฐานยืนยันว่าเงินเข้าบัญชีธนาคารแล้ว
          </p>

          <button
            type="button"
            style={{
              ...styles.button,
              ...styles.primaryButton,
              ...styles.fullButton,
              opacity: saving ? 0.6 : 1,
            }}
            onClick={saveRecord}
            disabled={saving}
          >
            {saving ? 'กำลังบันทึก...' : '💾 บันทึกข้อมูลสลิป'}
          </button>
        </section>

        <section style={styles.card}>
          <h2 style={styles.sectionTitle}>3. ข้อความ OCR สำหรับตรวจสอบ</h2>

          <p style={styles.sectionSubtitle}>
            ใช้ตรวจสอบข้อความต้นฉบับที่ระบบอ่านได้ หากข้อมูลไม่ตรงกับสลิป
          </p>

          <details>
            <summary style={{ cursor: 'pointer', fontWeight: 700 }}>
              ข้อความ OCR จากส่วนบนของสลิป
            </summary>

            <textarea
              style={{ ...styles.textArea, marginTop: 12 }}
              readOnly
              value={topOcrText}
              placeholder="ข้อความ OCR ส่วนบนจะแสดงที่นี่"
            />
          </details>

          <details style={{ marginTop: 16 }}>
            <summary style={{ cursor: 'pointer', fontWeight: 700 }}>
              ข้อความ OCR จากรูปทั้งหมด
            </summary>

            <textarea
              style={{ ...styles.textArea, marginTop: 12 }}
              readOnly
              value={ocrText}
              placeholder="ข้อความ OCR ทั้งหมดจะแสดงที่นี่"
            />
          </details>
        </section>

        <footer
          style={{
            textAlign: 'center',
            color: '#94a3b8',
            fontSize: 12,
            padding: '8px 0',
          }}
        >
          BIGO Slip Checker · Admin System
        </footer>
      </div>
    </main>
  );
}
