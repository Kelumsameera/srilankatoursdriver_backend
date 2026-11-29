"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Eye, EyeOff, Lock, Map, ShieldCheck, CalendarCheck, ArrowUpRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { roleLandingPath, useAuth } from "@/lib/admin/auth";
import { errorMessage } from "@/lib/admin/api";
import { Button, FieldError, Input, Label } from "@/components/admin/ui";

const schema = z.object({
  email: z.string().trim().email("Enter a valid email"),
  password: z.string().min(1, "Password is required"),
});
type Values = z.infer<typeof schema>;

function LoginForm() {
  const { login, user, loading } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next");
  const safeNext = next && (next.startsWith("/admin") || next.startsWith("/manager") || next.startsWith("/staff")) && !next.startsWith("//") ? next : null;
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  useEffect(() => {
    if (!loading && user) router.replace(safeNext ?? roleLandingPath(user.role?.name));
  }, [loading, user, router, safeNext]);

  const onSubmit = handleSubmit(async ({ email, password }) => {
    setError(null);
    try {
      const signedIn = await login(email, password);
      router.replace(safeNext ?? roleLandingPath(signedIn.role?.name));
    } catch (err) {
      setError(errorMessage(err));
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4" data-testid="login-form">
      <div>
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" autoComplete="username" aria-invalid={!!errors.email} {...register("email")} />
        <FieldError message={errors.email?.message} />
      </div>
      <div>
        <Label htmlFor="password">Password</Label>
        <div className="relative">
          <Input id="password" type={showPassword ? "text" : "password"} className="pe-12" autoComplete="current-password" aria-invalid={!!errors.password} {...register("password")} />
          <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} className="absolute inset-y-0 end-0 flex w-11 items-center justify-center rounded-xl text-slate-500 focus-visible:outline-2 focus-visible:outline-forest-600">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
        </div>
        <FieldError message={errors.password?.message} />
      </div>
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <Button type="submit" className="w-full" loading={isSubmitting}>
        Sign in
      </Button>
    </form>
  );
}

export default function AdminLoginPage() {
  return (
    <div className="admin-login grid min-h-dvh lg:grid-cols-2">
      <aside className="flex flex-col justify-between bg-[#102e38] p-7 text-white sm:p-12 lg:p-16">
        <div className="flex items-center gap-3"><span className="rounded-xl bg-white p-2"><Image src="/favicon-fallback.svg" alt="" width={32} height={32} /></span><div><p className="font-semibold">Sri Lanka Tours Driver</p><p className="text-sm text-white/60">Team workspace</p></div></div>
        <div className="my-10 max-w-md lg:my-20"><h2 className="font-sans text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">Exceptional journeys start with a well-organised team.</h2><p className="mt-5 text-base leading-7 text-white/70">Your bookings, tour packages and guest enquiries, together in one workspace.</p><div className="mt-8 hidden space-y-5 sm:block">{[{ icon: CalendarCheck, label: "Keep every booking on track" }, { icon: Map, label: "Build and manage memorable tours" }, { icon: ShieldCheck, label: "Work with secure team access" }].map((item) => <p key={item.label} className="flex items-center gap-3 text-sm text-white/80"><item.icon className="h-5 w-5 text-[#e8bf65]" />{item.label}</p>)}</div></div>
        <Link href="/en" className="inline-flex w-fit items-center gap-2 text-sm text-white/70 hover:text-white">Visit website<ArrowUpRight className="h-4 w-4" /></Link>
      </aside>
      <main className="flex items-center justify-center p-6 sm:p-12">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-10">
        <div className="mb-8">
          <span className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-forest-50 text-forest-700">
            <Lock className="h-5 w-5" />
          </span>
          <h1 className="font-sans text-2xl font-semibold tracking-tight text-slate-900">Welcome back</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">Sign in with your team account to manage the day ahead.</p>
        </div>
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
      </main>
    </div>
  );
}
