
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "activity_log": {
                  Row: {
                    "actor": string,"course_id": string,"created_at": string,"details": NonNullable<Json>,"id": string,"kind": string,"title": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor": string,"course_id": string,"created_at"?: string,"details"?: NonNullable<Json>,"id"?: string,"kind": string,"title"?: string | null,"user_id": string
                  }
                  Update: {
                    "actor"?: string,"course_id"?: string,"created_at"?: string,"details"?: NonNullable<Json>,"id"?: string,"kind"?: string,"title"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "activity_log_user_id_course_id_fkey"
      columns: ["user_id","course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "activity_log_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"assignments": {
                  Row: {
                    "client_request_id": string | null,"course_id": string,"created_at": string,"done_at": string | null,"due_at": string,"due_changed_at": string | null,"due_has_time": boolean,"est_remaining_minutes": number | null,"first_seen_at": string,"id": string,"is_manual_date": boolean,"kind": string,"missing_since": string | null,"moodle_url": string | null,"pre_connection": boolean,"previous_due_at": string | null,"removed_at": string | null,"seen_at": string | null,"source": string,"source_uid": string | null,"status": string,"target_date": string | null,"title": string,"topic": string | null,"updated_at": string,"user_id": string,"weight": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "client_request_id"?: string | null,"course_id": string,"created_at"?: string,"done_at"?: string | null,"due_at": string,"due_changed_at"?: string | null,"due_has_time"?: boolean,"est_remaining_minutes"?: number | null,"first_seen_at"?: string,"id"?: string,"is_manual_date"?: boolean,"kind": string,"missing_since"?: string | null,"moodle_url"?: string | null,"pre_connection"?: boolean,"previous_due_at"?: string | null,"removed_at"?: string | null,"seen_at"?: string | null,"source": string,"source_uid"?: string | null,"status"?: string,"target_date"?: string | null,"title": string,"topic"?: string | null,"updated_at"?: string,"user_id": string,"weight"?: number | null
                  }
                  Update: {
                    "client_request_id"?: string | null,"course_id"?: string,"created_at"?: string,"done_at"?: string | null,"due_at"?: string,"due_changed_at"?: string | null,"due_has_time"?: boolean,"est_remaining_minutes"?: number | null,"first_seen_at"?: string,"id"?: string,"is_manual_date"?: boolean,"kind"?: string,"missing_since"?: string | null,"moodle_url"?: string | null,"pre_connection"?: boolean,"previous_due_at"?: string | null,"removed_at"?: string | null,"seen_at"?: string | null,"source"?: string,"source_uid"?: string | null,"status"?: string,"target_date"?: string | null,"title"?: string,"topic"?: string | null,"updated_at"?: string,"user_id"?: string,"weight"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "assignments_user_id_course_id_fkey"
      columns: ["user_id","course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "assignments_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"calendar_markers": {
                  Row: {
                    "created_at": string,"ends_at": string,"id": string,"kind": string,"source_uid": string,"starts_at": string,"title": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"ends_at": string,"id"?: string,"kind": string,"source_uid": string,"starts_at": string,"title": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"ends_at"?: string,"id"?: string,"kind"?: string,"source_uid"?: string,"starts_at"?: string,"title"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "calendar_markers_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"calendar_source_secrets": {
                  Row: {
                    "auth_tag": string,"ciphertext": string,"created_at": string,"iv": string,"key_version": number,"source_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth_tag": string,"ciphertext": string,"created_at"?: string,"iv": string,"key_version": number,"source_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "auth_tag"?: string,"ciphertext"?: string,"created_at"?: string,"iv"?: string,"key_version"?: number,"source_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "calendar_source_secrets_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "calendar_source_secrets_user_id_source_id_fkey"
      columns: ["user_id","source_id"]
isOneToOne: false
      referencedRelation: "calendar_sources"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"calendar_sources": {
                  Row: {
                    "connected_at": string,"consecutive_failures": number,"created_at": string,"id": string,"kind": string,"last_attempt_at": string | null,"last_error_code": string | null,"last_success_at": string | null,"locked_until": string | null,"status": string,"updated_at": string,"url_host": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "connected_at"?: string,"consecutive_failures"?: number,"created_at"?: string,"id"?: string,"kind": string,"last_attempt_at"?: string | null,"last_error_code"?: string | null,"last_success_at"?: string | null,"locked_until"?: string | null,"status"?: string,"updated_at"?: string,"url_host": string,"user_id": string
                  }
                  Update: {
                    "connected_at"?: string,"consecutive_failures"?: number,"created_at"?: string,"id"?: string,"kind"?: string,"last_attempt_at"?: string | null,"last_error_code"?: string | null,"last_success_at"?: string | null,"locked_until"?: string | null,"status"?: string,"updated_at"?: string,"url_host"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "calendar_sources_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"class_sessions": {
                  Row: {
                    "cancelled": boolean,"course_id": string,"created_at": string,"ends_at": string,"id": string,"lecturer": string | null,"room": string | null,"session_type": string,"source_id": string,"source_uid": string,"starts_at": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancelled"?: boolean,"course_id": string,"created_at"?: string,"ends_at": string,"id"?: string,"lecturer"?: string | null,"room"?: string | null,"session_type"?: string,"source_id": string,"source_uid": string,"starts_at": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "cancelled"?: boolean,"course_id"?: string,"created_at"?: string,"ends_at"?: string,"id"?: string,"lecturer"?: string | null,"room"?: string | null,"session_type"?: string,"source_id"?: string,"source_uid"?: string,"starts_at"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "class_sessions_user_id_course_id_fkey"
      columns: ["user_id","course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "class_sessions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "class_sessions_user_id_source_id_fkey"
      columns: ["user_id","source_id"]
isOneToOne: false
      referencedRelation: "calendar_sources"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"course_aliases": {
                  Row: {
                    "confirmed": boolean,"course_id": string,"created_at": string,"id": string,"name_key": string,"raw_name": string,"source": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "confirmed"?: boolean,"course_id": string,"created_at"?: string,"id"?: string,"name_key": string,"raw_name": string,"source": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "confirmed"?: boolean,"course_id"?: string,"created_at"?: string,"id"?: string,"name_key"?: string,"raw_name"?: string,"source"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "course_aliases_user_id_course_id_fkey"
      columns: ["user_id","course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "course_aliases_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"courses": {
                  Row: {
                    "archived_at": string | null,"code": string | null,"color": string,"created_at": string,"id": string,"moodle_url": string | null,"name": string,"raw_code": string | null,"term_id": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"code"?: string | null,"color": string,"created_at"?: string,"id"?: string,"moodle_url"?: string | null,"name": string,"raw_code"?: string | null,"term_id"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "archived_at"?: string | null,"code"?: string | null,"color"?: string,"created_at"?: string,"id"?: string,"moodle_url"?: string | null,"name"?: string,"raw_code"?: string | null,"term_id"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "courses_term_fkey"
      columns: ["user_id","term_id"]
isOneToOne: false
      referencedRelation: "terms"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "courses_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"daily_visits": {
                  Row: {
                    "day": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"user_id": string
                  }
                  Update: {
                    "day"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "daily_visits_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"demo_daily": {
                  Row: {
                    "day": string,"entries": number
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"entries"?: number
                  }
                  Update: {
                    "day"?: string,"entries"?: number
                  }
                  Relationships: [
                    
                  ]
                },"exams": {
                  Row: {
                    "client_request_id": string | null,"course_id": string,"created_at": string,"ends_at": string | null,"id": string,"kind": string,"location": string | null,"missing_since": string | null,"moed": number | null,"registered": boolean | null,"source": string,"source_uid": string | null,"starts_at": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_request_id"?: string | null,"course_id": string,"created_at"?: string,"ends_at"?: string | null,"id"?: string,"kind": string,"location"?: string | null,"missing_since"?: string | null,"moed"?: number | null,"registered"?: boolean | null,"source": string,"source_uid"?: string | null,"starts_at": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "client_request_id"?: string | null,"course_id"?: string,"created_at"?: string,"ends_at"?: string | null,"id"?: string,"kind"?: string,"location"?: string | null,"missing_since"?: string | null,"moed"?: number | null,"registered"?: boolean | null,"source"?: string,"source_uid"?: string | null,"starts_at"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "exams_user_id_course_id_fkey"
      columns: ["user_id","course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "exams_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notes": {
                  Row: {
                    "body": string,"client_request_id": string | null,"course_id": string,"created_at": string,"id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"client_request_id"?: string | null,"course_id": string,"created_at"?: string,"id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "body"?: string,"client_request_id"?: string | null,"course_id"?: string,"created_at"?: string,"id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notes_user_id_course_id_fkey"
      columns: ["user_id","course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "notes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"practice_sheets": {
                  Row: {
                    "available_from": string,"client_request_id": string | null,"course_id": string,"created_at": string,"done_at": string | null,"id": string,"label": string,"sort": number,"target_date": string | null,"topic": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "available_from"?: string,"client_request_id"?: string | null,"course_id": string,"created_at"?: string,"done_at"?: string | null,"id"?: string,"label": string,"sort"?: number,"target_date"?: string | null,"topic"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "available_from"?: string,"client_request_id"?: string | null,"course_id"?: string,"created_at"?: string,"done_at"?: string | null,"id"?: string,"label"?: string,"sort"?: number,"target_date"?: string | null,"topic"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "practice_sheets_user_id_course_id_fkey"
      columns: ["user_id","course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "practice_sheets_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"email": string | null,"id": string,"source_connects": (string)[],"welcome_seen_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email"?: string | null,"id": string,"source_connects"?: (string)[],"welcome_seen_at"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"email"?: string | null,"id"?: string,"source_connects"?: (string)[],"welcome_seen_at"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"push_deliveries": {
                  Row: {
                    "delivery_key": string,"id": string,"sent_at": string,"subscription_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "delivery_key": string,"id"?: string,"sent_at"?: string,"subscription_id": string,"user_id": string
                  }
                  Update: {
                    "delivery_key"?: string,"id"?: string,"sent_at"?: string,"subscription_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_deliveries_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "push_deliveries_user_id_subscription_id_fkey"
      columns: ["user_id","subscription_id"]
isOneToOne: false
      referencedRelation: "push_subscriptions"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"push_subscriptions": {
                  Row: {
                    "auth": string,"created_at": string,"endpoint": string,"expired_at": string | null,"id": string,"last_success_at": string | null,"p256dh": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"endpoint": string,"expired_at"?: string | null,"id"?: string,"last_success_at"?: string | null,"p256dh": string,"user_id"?: string
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"endpoint"?: string,"expired_at"?: string | null,"id"?: string,"last_success_at"?: string | null,"p256dh"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_subscriptions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"reminder_settings": {
                  Row: {
                    "enabled": boolean,"id": string,"reminder_type": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "enabled"?: boolean,"id"?: string,"reminder_type": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "enabled"?: boolean,"id"?: string,"reminder_type"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reminder_settings_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"reminder_states": {
                  Row: {
                    "created_at": string,"id": string,"reminder_key": string,"snooze_count": number,"snoozed_until": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"reminder_key": string,"snooze_count"?: number,"snoozed_until"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"reminder_key"?: string,"snooze_count"?: number,"snoozed_until"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reminder_states_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"session_hides": {
                  Row: {
                    "course_id": string,"created_at": string,"id": string,"new_date": string | null,"new_end_time": string | null,"new_start_time": string | null,"on_date": string | null,"session_type": string,"start_time": string,"user_id": string,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "course_id": string,"created_at"?: string,"id"?: string,"new_date"?: string | null,"new_end_time"?: string | null,"new_start_time"?: string | null,"on_date"?: string | null,"session_type": string,"start_time": string,"user_id"?: string,"weekday": number
                  }
                  Update: {
                    "course_id"?: string,"created_at"?: string,"id"?: string,"new_date"?: string | null,"new_end_time"?: string | null,"new_start_time"?: string | null,"on_date"?: string | null,"session_type"?: string,"start_time"?: string,"user_id"?: string,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "session_hides_user_id_course_id_fkey"
      columns: ["user_id","course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "session_hides_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"study_allocations": {
                  Row: {
                    "assignment_id": string | null,"client_request_id": string | null,"course_id": string | null,"created_at": string,"day": string,"duration_minutes": number,"id": string,"kind": string,"makeup_of": string | null,"note": string | null,"outcome": string | null,"practice_sheet_id": string | null,"start_time": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assignment_id"?: string | null,"client_request_id"?: string | null,"course_id"?: string | null,"created_at"?: string,"day": string,"duration_minutes": number,"id"?: string,"kind"?: string,"makeup_of"?: string | null,"note"?: string | null,"outcome"?: string | null,"practice_sheet_id"?: string | null,"start_time"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "assignment_id"?: string | null,"client_request_id"?: string | null,"course_id"?: string | null,"created_at"?: string,"day"?: string,"duration_minutes"?: number,"id"?: string,"kind"?: string,"makeup_of"?: string | null,"note"?: string | null,"outcome"?: string | null,"practice_sheet_id"?: string | null,"start_time"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "study_allocations_makeup_fkey"
      columns: ["user_id","makeup_of"]
isOneToOne: true
      referencedRelation: "study_allocations"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "study_allocations_user_id_assignment_id_fkey"
      columns: ["user_id","assignment_id"]
isOneToOne: false
      referencedRelation: "assignments"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "study_allocations_user_id_course_id_fkey"
      columns: ["user_id","course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "study_allocations_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "study_allocations_user_id_practice_sheet_id_fkey"
      columns: ["user_id","practice_sheet_id"]
isOneToOne: false
      referencedRelation: "practice_sheets"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"sync_runs": {
                  Row: {
                    "counts": NonNullable<Json>,"created_at": string,"error_code": string | null,"finished_at": string | null,"id": string,"outcome": string,"source_id": string,"started_at": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "counts"?: NonNullable<Json>,"created_at"?: string,"error_code"?: string | null,"finished_at"?: string | null,"id"?: string,"outcome": string,"source_id": string,"started_at"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "counts"?: NonNullable<Json>,"created_at"?: string,"error_code"?: string | null,"finished_at"?: string | null,"id"?: string,"outcome"?: string,"source_id"?: string,"started_at"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sync_runs_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sync_runs_user_id_source_id_fkey"
      columns: ["user_id","source_id"]
isOneToOne: false
      referencedRelation: "calendar_sources"
      referencedColumns: ["user_id","id"]
    }
                  ]
                },"terms": {
                  Row: {
                    "created_at": string,"ends_on": string,"id": string,"label": string,"starts_on": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"ends_on": string,"id"?: string,"label": string,"starts_on": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"ends_on"?: string,"id"?: string,"label"?: string,"starts_on"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "terms_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"unavailable_blocks": {
                  Row: {
                    "client_request_id": string | null,"created_at": string,"end_time": string,"id": string,"repeat_until": string | null,"repeats_weekly": boolean,"start_date": string,"start_time": string,"title": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_request_id"?: string | null,"created_at"?: string,"end_time": string,"id"?: string,"repeat_until"?: string | null,"repeats_weekly"?: boolean,"start_date": string,"start_time": string,"title"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "client_request_id"?: string | null,"created_at"?: string,"end_time"?: string,"id"?: string,"repeat_until"?: string | null,"repeats_weekly"?: boolean,"start_date"?: string,"start_time"?: string,"title"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "unavailable_blocks_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"unavailable_exceptions": {
                  Row: {
                    "block_id": string,"cancelled": boolean,"created_at": string,"id": string,"new_date": string | null,"new_end_time": string | null,"new_start_time": string | null,"original_date": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "block_id": string,"cancelled"?: boolean,"created_at"?: string,"id"?: string,"new_date"?: string | null,"new_end_time"?: string | null,"new_start_time"?: string | null,"original_date": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "block_id"?: string,"cancelled"?: boolean,"created_at"?: string,"id"?: string,"new_date"?: string | null,"new_end_time"?: string | null,"new_start_time"?: string | null,"original_date"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "unavailable_exceptions_user_id_block_id_fkey"
      columns: ["user_id","block_id"]
isOneToOne: false
      referencedRelation: "unavailable_blocks"
      referencedColumns: ["user_id","id"]
    },{
      foreignKeyName: "unavailable_exceptions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "admin_stats":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_users":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"email": string,"last_visit": string,"name": string,"sources": number
            }[]
                           },
"apply_moodle_sync":
{ Args: { "p_items": Json,"p_skipped": number,"p_source_id": string }; Returns: Json
                           },
"apply_yedion_sync":
{ Args: { "p_payload": Json,"p_skipped": number,"p_source_id": string }; Returns: Json
                           },
"auto_match_courses":
{ Args: { "p_source_id": string }; Returns: number
                           },
"auto_match_user_courses":
{ Args: { "p_user": string }; Returns: number
                           },
"claim_source_sync":
{ Args: { "p_host_cap"?: number,"p_min_interval"?: string,"p_source_id": string }; Returns: {
              "consecutive_failures": number,"result": string,"user_id": string
            }[]
                           },
"confirm_course_separate":
{ Args: { "p_course_id": string }; Returns: undefined
                           },
"course_name_key":
{ Args: { "p_name": string }; Returns: string
                           },
"course_palette":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"course_words":
{ Args: { "p_name": string }; Returns: (string)[]
                           },
"create_manual_item":
{ Args: { "p_client_request_id": string,"p_course_id": string,"p_due_at": string,"p_due_has_time"?: boolean,"p_kind": string,"p_title": string,"p_topic"?: string }; Returns: string
                           },
"delete_manual_item":
{ Args: { "p_id": string }; Returns: undefined
                           },
"demo_accounts_full":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"due_sources":
{ Args: { "p_limit": number,"p_moodle_cutoff": string,"p_yedion_cutoff": string }; Returns: string[]
                           },
"log_activity":
{ Args: { "p_course_id": string,"p_details": Json,"p_kind": string,"p_title": string,"p_user_id": string }; Returns: undefined
                           },
"mark_allocation":
{ Args: { "p_id": string,"p_makeup_day"?: string,"p_makeup_start"?: string,"p_outcome": string }; Returns: string
                           },
"mark_welcome_seen":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"merge_courses":
{ Args: { "p_from": string,"p_into": string }; Returns: undefined
                           },
"merge_courses_for":
{ Args: { "p_from": string,"p_into": string,"p_user": string }; Returns: undefined
                           },
"moodle_link":
{ Args: { "p_url": string }; Returns: string
                           },
"note_source_connect":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"prune_history":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"put_source_secret":
{ Args: { "p_auth_tag": string,"p_ciphertext": string,"p_iv": string,"p_key_version": number,"p_source_id": string }; Returns: undefined
                           },
"record_visit":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"trigger_demo_cleanup":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"trigger_reminders":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"trigger_sync":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"unmark_allocation":
{ Args: { "p_id": string }; Returns: undefined
                           },
"update_manual_item":
{ Args: { "p_course_id": string,"p_due_at": string,"p_due_has_time"?: boolean,"p_id": string,"p_kind": string,"p_title": string,"p_topic"?: string }; Returns: undefined
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
