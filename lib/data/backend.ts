import { localAuth, localRepository } from "./local";
import type { AuthApi, Repository } from "./repository";
import { supabaseAuth, supabaseRepository } from "./supabase";

const useLocal = process.env.NEXT_PUBLIC_DATA_BACKEND === "local";

export const repository: Repository = useLocal ? localRepository : supabaseRepository;
export const auth: AuthApi = useLocal ? localAuth : supabaseAuth;
