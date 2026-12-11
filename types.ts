export interface AnalyzedPost {
  platform: string;
  /** Post author, e.g. "@handle" or a page/display name. */
  user: string;
  content: string;
  keywords: string[];
  originalLink: string;
  /** 'unavailable': no text could be read; 'partial': only a truncated preview was found. */
  contentStatus?: 'ok' | 'partial' | 'unavailable';
}

export interface SheetConfig {
  scriptUrl: string;
}

export enum AnalysisStatus {
  IDLE = 'IDLE',
  ANALYZING = 'ANALYZING',
  SUCCESS = 'SUCCESS',
  ERROR = 'ERROR',
}

export enum SaveStatus {
  IDLE = 'IDLE',
  SAVING = 'SAVING',
  SUCCESS = 'SUCCESS',
  ERROR = 'ERROR',
}
