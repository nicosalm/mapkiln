export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
	public: {
		Tables: {
			account_reports: {
				Row: {
					account_id: string;
					created_at: string;
					id: string;
					kind: string;
					note: string | null;
					reporter_id: string | null;
					resolved_at: string | null;
					resolved_by: string | null;
					status: string;
				};
				ComputedFields: never;
				Insert: {
					account_id: string;
					created_at?: string;
					id?: string;
					kind: string;
					note?: string | null;
					reporter_id?: string | null;
					resolved_at?: string | null;
					resolved_by?: string | null;
					status?: string;
				};
				Update: {
					account_id?: string;
					created_at?: string;
					id?: string;
					kind?: string;
					note?: string | null;
					reporter_id?: string | null;
					resolved_at?: string | null;
					resolved_by?: string | null;
					status?: string;
				};
				Relationships: [
					{
						foreignKeyName: 'account_reports_account_id_fkey';
						columns: ['account_id'];
						isOneToOne: false;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'account_reports_reporter_id_fkey';
						columns: ['reporter_id'];
						isOneToOne: false;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
				];
			};
			admin_audit_log: {
				Row: {
					action: string;
					actor_id: string;
					created_at: string;
					id: number;
					metadata: Json | null;
					reason: string | null;
					target_id: string;
					target_type: string;
				};
				ComputedFields: never;
				Insert: {
					action: string;
					actor_id: string;
					created_at?: string;
					id?: never;
					metadata?: Json | null;
					reason?: string | null;
					target_id: string;
					target_type: string;
				};
				Update: {
					action?: string;
					actor_id?: string;
					created_at?: string;
					id?: never;
					metadata?: Json | null;
					reason?: string | null;
					target_id?: string;
					target_type?: string;
				};
				Relationships: [];
			};
			admin_view_tokens: {
				Row: {
					admin_id: string;
					expires_at: string;
					token: string;
					world_id: string;
				};
				ComputedFields: never;
				Insert: {
					admin_id: string;
					expires_at: string;
					token: string;
					world_id: string;
				};
				Update: {
					admin_id?: string;
					expires_at?: string;
					token?: string;
					world_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: 'admin_view_tokens_world_id_fkey';
						columns: ['world_id'];
						isOneToOne: false;
						referencedRelation: 'worlds';
						referencedColumns: ['id'];
					},
				];
			};
			billing_customers: {
				Row: {
					created_at: string;
					customer_id: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					created_at?: string;
					customer_id: string;
					user_id: string;
				};
				Update: {
					created_at?: string;
					customer_id?: string;
					user_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: 'billing_customers_user_id_fkey';
						columns: ['user_id'];
						isOneToOne: true;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
				];
			};
			card_tokens: {
				Row: {
					asked_at: string;
					expires_at: string;
					token: string;
					world_id: string;
				};
				ComputedFields: never;
				Insert: {
					asked_at: string;
					expires_at: string;
					token: string;
					world_id: string;
				};
				Update: {
					asked_at?: string;
					expires_at?: string;
					token?: string;
					world_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: 'card_tokens_world_id_fkey';
						columns: ['world_id'];
						isOneToOne: false;
						referencedRelation: 'worlds';
						referencedColumns: ['id'];
					},
				];
			};
			email_invite_sends: {
				Row: {
					count: number;
					sent_on: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					count: number;
					sent_on: string;
					user_id: string;
				};
				Update: {
					count?: number;
					sent_on?: string;
					user_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: 'email_invite_sends_user_id_fkey';
						columns: ['user_id'];
						isOneToOne: true;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
				];
			};
			entitlement_config: {
				Row: {
					config: NonNullable<Json>;
					id: boolean;
					updated_at: string;
					updated_by: string | null;
				};
				ComputedFields: never;
				Insert: {
					config: NonNullable<Json>;
					id?: boolean;
					updated_at?: string;
					updated_by?: string | null;
				};
				Update: {
					config?: NonNullable<Json>;
					id?: boolean;
					updated_at?: string;
					updated_by?: string | null;
				};
				Relationships: [];
			};
			entitlements: {
				Row: {
					created_at: string;
					ends_at: string | null;
					granted_by: string | null;
					grants: Json | null;
					id: string;
					reason: string | null;
					source: string;
					source_ref: string | null;
					starts_at: string;
					tier: string | null;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					created_at?: string;
					ends_at?: string | null;
					granted_by?: string | null;
					grants?: Json | null;
					id?: string;
					reason?: string | null;
					source: string;
					source_ref?: string | null;
					starts_at?: string;
					tier?: string | null;
					user_id: string;
				};
				Update: {
					created_at?: string;
					ends_at?: string | null;
					granted_by?: string | null;
					grants?: Json | null;
					id?: string;
					reason?: string | null;
					source?: string;
					source_ref?: string | null;
					starts_at?: string;
					tier?: string | null;
					user_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: 'entitlements_user_id_fkey';
						columns: ['user_id'];
						isOneToOne: false;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
				];
			};
			profiles: {
				Row: {
					bio: string | null;
					created_at: string;
					display_name: string | null;
					id: string;
					last_seen_at: string | null;
					photo_key: string | null;
					photo_shown: boolean;
					suspended_at: string | null;
					username: string;
					website: string | null;
				};
				ComputedFields: never;
				Insert: {
					bio?: string | null;
					created_at?: string;
					display_name?: string | null;
					id: string;
					last_seen_at?: string | null;
					photo_key?: string | null;
					photo_shown?: boolean;
					suspended_at?: string | null;
					username: string;
					website?: string | null;
				};
				Update: {
					bio?: string | null;
					created_at?: string;
					display_name?: string | null;
					id?: string;
					last_seen_at?: string | null;
					photo_key?: string | null;
					photo_shown?: boolean;
					suspended_at?: string | null;
					username?: string;
					website?: string | null;
				};
				Relationships: [];
			};
			promo_codes: {
				Row: {
					batch: string;
					code: string;
					created_at: string;
					created_by: string;
					days: number | null;
					expires_at: string | null;
					id: string;
					max_uses: number;
					redeemed_at: string | null;
					redeemed_by: string | null;
					tier: string;
					uses: number;
				};
				ComputedFields: never;
				Insert: {
					batch: string;
					code: string;
					created_at?: string;
					created_by: string;
					days?: number | null;
					expires_at?: string | null;
					id?: string;
					max_uses?: number;
					redeemed_at?: string | null;
					redeemed_by?: string | null;
					tier: string;
					uses?: number;
				};
				Update: {
					batch?: string;
					code?: string;
					created_at?: string;
					created_by?: string;
					days?: number | null;
					expires_at?: string | null;
					id?: string;
					max_uses?: number;
					redeemed_at?: string | null;
					redeemed_by?: string | null;
					tier?: string;
					uses?: number;
				};
				Relationships: [
					{
						foreignKeyName: 'promo_codes_redeemed_by_fkey';
						columns: ['redeemed_by'];
						isOneToOne: false;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
				];
			};
			reports: {
				Row: {
					created_at: string;
					details: Json | null;
					id: string;
					kind: string;
					reporter_id: string | null;
					resolved_at: string | null;
					resolved_by: string | null;
					status: string;
					takedown_id: string | null;
					world_id: string;
				};
				ComputedFields: never;
				Insert: {
					created_at?: string;
					details?: Json | null;
					id?: string;
					kind: string;
					reporter_id?: string | null;
					resolved_at?: string | null;
					resolved_by?: string | null;
					status?: string;
					takedown_id?: string | null;
					world_id: string;
				};
				Update: {
					created_at?: string;
					details?: Json | null;
					id?: string;
					kind?: string;
					reporter_id?: string | null;
					resolved_at?: string | null;
					resolved_by?: string | null;
					status?: string;
					takedown_id?: string | null;
					world_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: 'reports_reporter_id_fkey';
						columns: ['reporter_id'];
						isOneToOne: false;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'reports_takedown_id_fkey';
						columns: ['takedown_id'];
						isOneToOne: false;
						referencedRelation: 'takedowns';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'reports_world_id_fkey';
						columns: ['world_id'];
						isOneToOne: false;
						referencedRelation: 'worlds';
						referencedColumns: ['id'];
					},
				];
			};
			takedowns: {
				Row: {
					counter: Json | null;
					counter_sent_at: string | null;
					countered_at: string | null;
					id: string;
					kind: string;
					owner_id: string;
					reason: string;
					restored_at: string | null;
					taken_at: string;
					taken_by: string;
					world_id: string | null;
				};
				ComputedFields: never;
				Insert: {
					counter?: Json | null;
					counter_sent_at?: string | null;
					countered_at?: string | null;
					id?: string;
					kind: string;
					owner_id: string;
					reason: string;
					restored_at?: string | null;
					taken_at?: string;
					taken_by: string;
					world_id?: string | null;
				};
				Update: {
					counter?: Json | null;
					counter_sent_at?: string | null;
					countered_at?: string | null;
					id?: string;
					kind?: string;
					owner_id?: string;
					reason?: string;
					restored_at?: string | null;
					taken_at?: string;
					taken_by?: string;
					world_id?: string | null;
				};
				Relationships: [
					{
						foreignKeyName: 'takedowns_owner_id_fkey';
						columns: ['owner_id'];
						isOneToOne: false;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'takedowns_world_id_fkey';
						columns: ['world_id'];
						isOneToOne: false;
						referencedRelation: 'worlds';
						referencedColumns: ['id'];
					},
				];
			};
			world_email_invites: {
				Row: {
					created_at: string;
					email: string;
					invited_by: string | null;
					role: Database['public']['Enums']['world_role'];
					token: string;
					world_id: string;
				};
				ComputedFields: never;
				Insert: {
					created_at?: string;
					email: string;
					invited_by?: string | null;
					role: Database['public']['Enums']['world_role'];
					token: string;
					world_id: string;
				};
				Update: {
					created_at?: string;
					email?: string;
					invited_by?: string | null;
					role?: Database['public']['Enums']['world_role'];
					token?: string;
					world_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: 'world_email_invites_invited_by_fkey';
						columns: ['invited_by'];
						isOneToOne: false;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'world_email_invites_world_id_fkey';
						columns: ['world_id'];
						isOneToOne: false;
						referencedRelation: 'worlds';
						referencedColumns: ['id'];
					},
				];
			};
			world_invites: {
				Row: {
					created_at: string;
					created_by: string | null;
					role: Database['public']['Enums']['world_role'];
					token: string;
					world_id: string;
				};
				ComputedFields: never;
				Insert: {
					created_at?: string;
					created_by?: string | null;
					role: Database['public']['Enums']['world_role'];
					token: string;
					world_id: string;
				};
				Update: {
					created_at?: string;
					created_by?: string | null;
					role?: Database['public']['Enums']['world_role'];
					token?: string;
					world_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: 'world_invites_created_by_fkey';
						columns: ['created_by'];
						isOneToOne: false;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'world_invites_world_id_fkey';
						columns: ['world_id'];
						isOneToOne: false;
						referencedRelation: 'worlds';
						referencedColumns: ['id'];
					},
				];
			};
			world_members: {
				Row: {
					created_at: string;
					invited_by: string | null;
					role: Database['public']['Enums']['world_role'];
					user_id: string;
					world_id: string;
				};
				ComputedFields: never;
				Insert: {
					created_at?: string;
					invited_by?: string | null;
					role: Database['public']['Enums']['world_role'];
					user_id: string;
					world_id: string;
				};
				Update: {
					created_at?: string;
					invited_by?: string | null;
					role?: Database['public']['Enums']['world_role'];
					user_id?: string;
					world_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: 'world_members_invited_by_fkey';
						columns: ['invited_by'];
						isOneToOne: false;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'world_members_user_id_fkey';
						columns: ['user_id'];
						isOneToOne: false;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'world_members_world_id_fkey';
						columns: ['world_id'];
						isOneToOne: false;
						referencedRelation: 'worlds';
						referencedColumns: ['id'];
					},
				];
			};
			world_versions: {
				Row: {
					created_at: string;
					created_by: string | null;
					doc_bytes: number;
					id: string;
					kind: string;
					name: string | null;
					schema_version: number;
					world_id: string;
				};
				ComputedFields: never;
				Insert: {
					created_at?: string;
					created_by?: string | null;
					doc_bytes: number;
					id: string;
					kind: string;
					name?: string | null;
					schema_version: number;
					world_id: string;
				};
				Update: {
					created_at?: string;
					created_by?: string | null;
					doc_bytes?: number;
					id?: string;
					kind?: string;
					name?: string | null;
					schema_version?: number;
					world_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: 'world_versions_created_by_fkey';
						columns: ['created_by'];
						isOneToOne: false;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'world_versions_world_id_fkey';
						columns: ['world_id'];
						isOneToOne: false;
						referencedRelation: 'worlds';
						referencedColumns: ['id'];
					},
				];
			};
			world_votes: {
				Row: {
					created_at: string;
					user_id: string;
					world_id: string;
				};
				ComputedFields: never;
				Insert: {
					created_at?: string;
					user_id: string;
					world_id: string;
				};
				Update: {
					created_at?: string;
					user_id?: string;
					world_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: 'world_votes_user_id_fkey';
						columns: ['user_id'];
						isOneToOne: false;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'world_votes_world_id_fkey';
						columns: ['world_id'];
						isOneToOne: false;
						referencedRelation: 'worlds';
						referencedColumns: ['id'];
					},
				];
			};
			worlds: {
				Row: {
					card_asked_at: string | null;
					card_drawn_at: string | null;
					created_at: string;
					deleted_at: string | null;
					description: string | null;
					doc_bytes: number | null;
					id: string;
					listed_at: string | null;
					name: string;
					owner_id: string;
					public_token: string | null;
					takedown_reason: string | null;
					thumbnail_key: string | null;
					updated_at: string;
					visibility: string;
					vote_count: number;
				};
				ComputedFields: never;
				Insert: {
					card_asked_at?: string | null;
					card_drawn_at?: string | null;
					created_at?: string;
					deleted_at?: string | null;
					description?: string | null;
					doc_bytes?: number | null;
					id: string;
					listed_at?: string | null;
					name: string;
					owner_id: string;
					public_token?: string | null;
					takedown_reason?: string | null;
					thumbnail_key?: string | null;
					updated_at?: string;
					visibility?: string;
					vote_count?: number;
				};
				Update: {
					card_asked_at?: string | null;
					card_drawn_at?: string | null;
					created_at?: string;
					deleted_at?: string | null;
					description?: string | null;
					doc_bytes?: number | null;
					id?: string;
					listed_at?: string | null;
					name?: string;
					owner_id?: string;
					public_token?: string | null;
					takedown_reason?: string | null;
					thumbnail_key?: string | null;
					updated_at?: string;
					visibility?: string;
					vote_count?: number;
				};
				Relationships: [
					{
						foreignKeyName: 'worlds_owner_id_fkey';
						columns: ['owner_id'];
						isOneToOne: false;
						referencedRelation: 'profiles';
						referencedColumns: ['id'];
					},
				];
			};
		};
		Views: {
			[_ in never]: never;
		};
		Functions: {
			accept_invite: { Args: { p_token: string }; Returns: string };
			add_world_version: {
				Args: {
					p_doc_bytes: number;
					p_id: string;
					p_kind: string;
					p_name: string;
					p_schema_version: number;
					p_world_id: string;
				};
				Returns: undefined;
			};
			admin_account: { Args: { p_user: string }; Returns: Json };
			admin_account_worlds: {
				Args: { p_limit: number; p_offset: number; p_user: string };
				Returns: Json;
			};
			admin_accounts: {
				Args: { p_limit: number; p_offset: number; p_query: string };
				Returns: Json;
			};
			admin_batch_codes: {
				Args: { p_batch: string };
				Returns: {
					code: string;
					max_uses: number;
					redeemable: boolean;
					uses: number;
				}[];
			};
			admin_batch_redemptions: {
				Args: { p_batch: string; p_limit: number; p_offset: number };
				Returns: Json;
			};
			admin_batches: { Args: { p_limit: number; p_offset: number }; Returns: Json };
			admin_clear_profile: { Args: { p_field: string; p_user: string }; Returns: boolean };
			admin_counter_notice: { Args: { p_world: string }; Returns: Json };
			admin_delete_account: { Args: { p_user: string }; Returns: undefined };
			admin_delete_codes: { Args: { p_batch: string }; Returns: Json };
			admin_dismiss_account_reports: {
				Args: { p_account: string; p_admin: string };
				Returns: number;
			};
			admin_dismiss_reports: { Args: { p_admin: string; p_world: string }; Returns: number };
			admin_end_grant: { Args: { p_entitlement: string; p_user: string }; Returns: boolean };
			admin_find_accounts: {
				Args: { p_limit: number; p_query: string };
				Returns: {
					created_at: string;
					display_name: string;
					email: string;
					id: string;
					last_sign_in_at: string;
				}[];
			};
			admin_flagged: { Args: { p_limit: number; p_offset: number }; Returns: Json };
			admin_lift_takedown: { Args: { p_world: string }; Returns: boolean };
			admin_make_codes: {
				Args: {
					p_admin: string;
					p_batch: string;
					p_count: number;
					p_days: number;
					p_expires_at: string;
					p_prefix: string;
					p_tier: string;
					p_uses: number;
				};
				Returns: string[];
			};
			admin_mark_counter_sent: { Args: { p_world: string }; Returns: boolean };
			admin_mark_suspended: { Args: { p_suspended: boolean; p_user: string }; Returns: undefined };
			admin_remove_photo: { Args: { p_user: string }; Returns: boolean };
			admin_reported_accounts: { Args: { p_limit: number; p_offset: number }; Returns: Json };
			admin_reports: { Args: Record<PropertyKey, never>; Returns: Json };
			admin_restore_world: { Args: { p_world: string }; Returns: boolean };
			admin_stats: { Args: { p_days: number }; Returns: Json };
			admin_take_down: {
				Args: {
					p_admin: string;
					p_kind: string;
					p_notice: string;
					p_reason: string;
					p_world: string;
				};
				Returns: Json;
			};
			admin_takedowns: { Args: Record<PropertyKey, never>; Returns: Json };
			admin_taken_down: { Args: { p_limit: number; p_offset: number }; Returns: Json };
			admin_transfer_world: { Args: { p_owner: string; p_world: string }; Returns: undefined };
			admin_view_token: { Args: { p_admin: string; p_world: string }; Returns: string };
			cancel_email_invite: { Args: { p_email: string; p_world_id: string }; Returns: undefined };
			card_asked: {
				Args: { p_token: string };
				Returns: {
					asked_at: string;
					world_id: string;
				}[];
			};
			claim_world: { Args: { p_id: string; p_name: string }; Returns: undefined };
			create_world: { Args: { p_id: string; p_name: string }; Returns: undefined };
			delete_my_account: { Args: Record<PropertyKey, never>; Returns: undefined };
			delete_world: { Args: { p_id: string }; Returns: undefined };
			email_invites: {
				Args: { p_world_id: string };
				Returns: {
					created_at: string;
					email: string;
					role: Database['public']['Enums']['world_role'];
				}[];
			};
			file_copyright_notice: {
				Args: {
					p_address: string;
					p_email: string;
					p_infringing: string;
					p_name: string;
					p_phone: string;
					p_signature: string;
					p_work: string;
					p_world_id: string;
				};
				Returns: undefined;
			};
			file_counter_notice: {
				Args: {
					p_address: string;
					p_name: string;
					p_phone: string;
					p_signature: string;
					p_world_id: string;
				};
				Returns: undefined;
			};
			flag_for_words: {
				Args: { p_names: string[]; p_token: string };
				Returns: {
					first: boolean;
					world_name: string;
				}[];
			};
			flag_world: {
				Args: { p_kind: string; p_note: string; p_world_id: string };
				Returns: boolean;
			};
			free_entitlements: { Args: Record<PropertyKey, never>; Returns: Json };
			gallery: {
				Args: { p_limit: number; p_offset: number; p_order: string };
				Returns: {
					card_drawn_at: string;
					description: string;
					id: string;
					listed_at: string;
					member: boolean;
					name: string;
					owner_id: string;
					owner_name: string;
					owner_photo: string;
					owner_username: string;
					voted: boolean;
					votes: number;
				}[];
			};
			gallery_card: {
				Args: { p_world_id: string };
				Returns: {
					card_drawn_at: string;
					description: string;
					id: string;
					listed_at: string;
					member: boolean;
					name: string;
					owner_id: string;
					owner_name: string;
					owner_photo: string;
					owner_username: string;
					voted: boolean;
					votes: number;
				}[];
			};
			invite_by_email: {
				Args: {
					p_email: string;
					p_role: Database['public']['Enums']['world_role'];
					p_world_id: string;
				};
				Returns: {
					inviter_name: string;
					token: string;
					world_name: string;
				}[];
			};
			invite_links: {
				Args: { p_world_id: string };
				Returns: {
					role: Database['public']['Enums']['world_role'];
					token: string;
				}[];
			};
			keep_card: {
				Args: { p_token: string };
				Returns: {
					drawn_at: string;
					replaced_at: string;
					world_id: string;
				}[];
			};
			my_account_report: { Args: { p_account: string }; Returns: string };
			my_billing: { Args: Record<PropertyKey, never>; Returns: Json };
			my_copyright_takedowns: {
				Args: Record<PropertyKey, never>;
				Returns: {
					countered_at: string;
					reason: string;
					taken_at: string;
					world_id: string;
					world_name: string;
				}[];
			};
			my_entitlements: { Args: Record<PropertyKey, never>; Returns: Json };
			my_flag: { Args: { p_world_id: string }; Returns: string };
			my_holdings: {
				Args: Record<PropertyKey, never>;
				Returns: {
					ends_at: string;
					running: boolean;
					starts_at: string;
					tier: string;
				}[];
			};
			my_karma: { Args: Record<PropertyKey, never>; Returns: number };
			my_worlds: {
				Args: Record<PropertyKey, never>;
				Returns: {
					created_at: string;
					deleted_at: string;
					description: string;
					doc_bytes: number;
					id: string;
					member_count: number;
					name: string;
					owner_id: string;
					owner_name: string;
					role: Database['public']['Enums']['world_role'];
					thumbnail_key: string;
					updated_at: string;
					visibility: string;
				}[];
			};
			note_seen: { Args: Record<PropertyKey, never>; Returns: undefined };
			photo_change_left: { Args: Record<PropertyKey, never>; Returns: boolean };
			photo_shown_key: { Args: { p_account: string }; Returns: string };
			profile: { Args: { p_cards: number; p_username: string }; Returns: Json };
			public_card: { Args: { p_world_id: string }; Returns: string };
			public_world: {
				Args: { p_token: string };
				Returns: {
					id: string;
					name: string;
				}[];
			};
			record_subscription: {
				Args: {
					p_customer: string;
					p_ends: string;
					p_starts: string;
					p_subscription: string;
					p_user: string;
				};
				Returns: string;
			};
			redeem_code: { Args: { p_code: string }; Returns: Json };
			remove_member: { Args: { p_user_id: string; p_world_id: string }; Returns: undefined };
			remove_photo: { Args: Record<PropertyKey, never>; Returns: undefined };
			renew_invite_link: {
				Args: { p_role: Database['public']['Enums']['world_role']; p_world_id: string };
				Returns: string;
			};
			renew_public_link: { Args: { p_world_id: string }; Returns: string };
			report_account: {
				Args: { p_account: string; p_kind: string; p_note: string };
				Returns: string;
			};
			restore_world: { Args: { p_id: string }; Returns: undefined };
			set_member_role: {
				Args: {
					p_role: Database['public']['Enums']['world_role'];
					p_user_id: string;
					p_world_id: string;
				};
				Returns: undefined;
			};
			set_photo: { Args: { p_key: string }; Returns: undefined };
			set_thumbnail: { Args: { p_drawn_at_ms: number; p_world_id: string }; Returns: string };
			set_visibility: { Args: { p_visibility: string; p_world_id: string }; Returns: string };
			show_photo: { Args: { p_shown: boolean }; Returns: undefined };
			sitemap_worlds: {
				Args: { p_limit: number; p_offset: number };
				Returns: {
					changed_at: string;
					id: string;
				}[];
			};
			trash_world: { Args: { p_id: string }; Returns: undefined };
			vote_for_world: { Args: { p_vote: boolean; p_world_id: string }; Returns: number };
			world_entitlements: { Args: { p_world_id: string }; Returns: Json };
			world_head: {
				Args: { p_world_id: string };
				Returns: {
					card_drawn_at: string;
					description: string;
					listed: boolean;
					name: string;
					owner_name: string;
				}[];
			};
			world_history: {
				Args: { p_world_id: string };
				Returns: {
					created_at: string;
					created_by: string;
					creator_name: string;
					creator_photo: string;
					doc_bytes: number;
					id: string;
					kind: string;
					name: string;
				}[];
			};
			world_marks: {
				Args: { p_world_id: string };
				Returns: {
					user_id: string;
				}[];
			};
			world_people: {
				Args: { p_world_id: string };
				Returns: {
					display_name: string;
					photo: string;
					role: Database['public']['Enums']['world_role'];
					user_id: string;
					username: string;
				}[];
			};
			world_sharing: {
				Args: { p_world_id: string };
				Returns: {
					public_token: string;
					takedown_kind: string;
					takedown_reason: string;
					visibility: string;
				}[];
			};
		};
		Enums: {
			world_role: 'owner' | 'editor' | 'viewer';
		};
		CompositeTypes: {
			[_ in never]: never;
		};
	};
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
	DefaultSchemaTableNameOrOptions extends
		| keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
		| { schema: keyof DatabaseWithoutInternals },
	TableName extends DefaultSchemaTableNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals;
	}
		? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
				DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
		: never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
	? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
			DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
			Row: infer R;
		}
		? R
		: never
	: DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
		? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
				Row: infer R;
			}
			? R
			: never
		: never;

export type TablesInsert<
	DefaultSchemaTableNameOrOptions extends
		| keyof DefaultSchema['Tables']
		| { schema: keyof DatabaseWithoutInternals },
	TableName extends DefaultSchemaTableNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals;
	}
		? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
		: never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
	? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
			Insert: infer I;
		}
		? I
		: never
	: DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
		? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
				Insert: infer I;
			}
			? I
			: never
		: never;

export type TablesUpdate<
	DefaultSchemaTableNameOrOptions extends
		| keyof DefaultSchema['Tables']
		| { schema: keyof DatabaseWithoutInternals },
	TableName extends DefaultSchemaTableNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals;
	}
		? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
		: never = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
	? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
			Update: infer U;
		}
		? U
		: never
	: DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
		? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
				Update: infer U;
			}
			? U
			: never
		: never;

export type Enums<
	DefaultSchemaEnumNameOrOptions extends
		| keyof DefaultSchema['Enums']
		| { schema: keyof DatabaseWithoutInternals },
	EnumName extends DefaultSchemaEnumNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals;
	}
		? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
		: never = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
	? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
	: DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
		? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
		: never;

export type CompositeTypes<
	PublicCompositeTypeNameOrOptions extends
		| keyof DefaultSchema['CompositeTypes']
		| { schema: keyof DatabaseWithoutInternals },
	CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals;
	}
		? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
		: never = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
	? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
	: PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
		? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
		: never;

export const Constants = {
	public: {
		Enums: {
			world_role: ['owner', 'editor', 'viewer'],
		},
	},
} as const;
