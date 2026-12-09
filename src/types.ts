export type VaultMode = 'upload' | 'retrieve' | 'playground';

export interface VaultFile {
  key: string;
  name: string;
  size: number;
  created_at: string;
  updated_at?: string;
  comment?: string;
  uploaderName?: string;
}

export interface ApiResponse<T = any> {
  success: boolean;
  message?: string;
  error?: string;
  file?: VaultFile;
  files?: VaultFile[];
  storageType?: 'supabase' | 'local_demo';
  downloadUrl?: string;
  data?: T;
}

export interface PlaygroundUser {
  id: string;
  name: string;
  joinedAt: string;
}

export interface PlaygroundMessage {
  id: string;
  senderId: string;
  senderName: string;
  kind: 'text' | 'code' | 'system';
  content: string;
  language?: string;
  createdAt: string;
}
