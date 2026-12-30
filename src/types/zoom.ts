export type FieldType = 'text' | 'number' | 'radio' | 'select' | 'autosearch';

export interface FormFieldSchema {
  field_id: string;
  event_id: string;
  field_key: string;
  label: string;
  field_type: FieldType;
  required: boolean;
  sort_order: number;
  placeholder: string;
  options: string[];
  parent_field_key: string;
  auto_uppercase?: boolean;
}

/**
 * Daftar pilihan bertingkat:
 * { [kode_pertanyaan]: { [jawaban_pertanyaan_induk]: string[] } }
 */
export type DependentOptionsMap = Record<string, Record<string, string[]>>;

export interface ZoomEventSchema {
  event_id: string;
  title: string;
  description: string;
  schedule_text: string;
  zoom_base_url: string;
  zoom_pwd: string;
  rename_template: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  fields: FormFieldSchema[];
  dependent_options: DependentOptionsMap;
}

export interface ParticipantRecord {
  wa_number: string;
  full_name: string;
  default_unit: string;
  default_region: string;
  default_role: string;
  extra_fields: Record<string, string>;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface BulkImportParticipantsResult {
  ok: boolean;
  inserted: number;
  updated: number;
  skipped: number;
}

export type JoinActionType = 'JOIN_FIRST' | 'REJOIN_UPDATE';

export interface RegistrationRecord {
  registration_id: string;
  event_id: string;
  wa_number: string;
  display_name: string;
  answers: Record<string, string>;
  zoom_url: string;
  join_count: number;
  first_join_at: string;
  last_join_at: string;
  last_join_type: JoinActionType;
}

export interface JoinHistoryRecord {
  history_id: string;
  event_id: string;
  wa_number: string;
  join_type: JoinActionType;
  display_name: string;
  answers: Record<string, string>;
  zoom_url: string;
  joined_at: string;
}

export interface LookupParticipantResult {
  ok: boolean;
  found: boolean;
  wa_number: string;
  source: 'event_registration' | 'recent_registration' | 'participant_master' | null;
  already_registered_in_event: boolean;
  join_count: number;
  last_display_name: string;
  answers: Record<string, string>;
}

export interface SubmitRegistrationResult {
  ok: boolean;
  registration_id: string;
  history_id: string;
  event_id: string;
  event_title: string;
  wa_number: string;
  display_name: string;
  zoom_url: string;
  join_type: JoinActionType;
  join_count: number;
  joined_at: string;
  answers: Record<string, string>;
}

export interface AppPublicSettings {
  app_title: string;
  organization_name: string;
  timezone?: string;
}

export interface PublicBootstrapResult {
  ok: boolean;
  events: ZoomEventSchema[];
  selected_event_id: string;
  organization_name: string;
  app_title: string;
  warning?: string;
}

export interface AdminBootstrapResult {
  ok: boolean;
  events: ZoomEventSchema[];
  participants: ParticipantRecord[];
  registrations: RegistrationRecord[];
  history: JoinHistoryRecord[];
  settings: AppPublicSettings;
}
