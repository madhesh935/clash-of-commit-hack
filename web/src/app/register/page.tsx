'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight } from 'lucide-react';
import { useFinNexusStore } from '@/store/useFinNexusStore';
import { useShallow } from 'zustand/react/shallow';

const registerSchema = z.object({
  fullName: z.string().min(2, 'Full name is required'),
  email: z.string().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  mobile: z.string().min(10, 'Enter a valid 10-digit mobile number'),
  accountType: z.enum(['Individual', 'Parent / Family', 'Business Owner']),
});

type RegisterForm = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const router = useRouter();
  const { updateUserProfile, pushToast } = useFinNexusStore(
    useShallow((s) => ({ updateUserProfile: s.updateUserProfile, pushToast: s.pushToast }))
  );

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterForm>({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    resolver: zodResolver(registerSchema) as any,
    defaultValues: {
      fullName: 'Arjun Sharma',
      email: 'arjun.sharma@finnexus.in',
      password: 'FinNexus@2026',
      mobile: '+91 98401 23456',
      accountType: 'Business Owner',
    },
  });

  const onSubmit = (data: RegisterForm) => {
    updateUserProfile({
      name: data.fullName,
      email: data.email,
      phone: data.mobile,
      role: data.accountType === 'Business Owner' ? 'owner' : data.accountType === 'Parent / Family' ? 'parent' : 'owner',
    });
    pushToast({ title: 'Profile Registered', description: 'Continuing to onboarding setup.', variant: 'success' });
    router.push('/onboarding');
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#080B12] text-[#F1F5F9] p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#151B29] border border-white/10 p-6 sm:p-8 space-y-5 shadow-2xl">
        <div>
          <div className="text-xs font-bold text-[#38D9FF] uppercase tracking-wider">FinNexus OS</div>
          <h1 className="text-xl font-bold mt-1">Create Your Account</h1>
          <p className="text-xs text-[#94A3B8]">Configure your unified personal, family & business profile</p>
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3 text-xs">
          <div>
            <label htmlFor="register-full-name" className="block text-[#94A3B8] mb-1">Full Name</label>
            <input id="register-full-name" {...register('fullName')} className="w-full rounded-xl bg-[#1B2333] border border-white/10 px-3 py-2 text-sm" />
            {errors.fullName && <p className="text-[#FF5B70] mt-0.5">{errors.fullName.message}</p>}
          </div>
          <div>
            <label htmlFor="register-email" className="block text-[#94A3B8] mb-1">Email</label>
            <input id="register-email" type="email" {...register('email')} className="w-full rounded-xl bg-[#1B2333] border border-white/10 px-3 py-2 text-sm" />
            {errors.email && <p className="text-[#FF5B70] mt-0.5">{errors.email.message}</p>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="register-password" className="block text-[#94A3B8] mb-1">Password</label>
              <input id="register-password" type="password" {...register('password')} className="w-full rounded-xl bg-[#1B2333] border border-white/10 px-3 py-2 text-sm" />
              {errors.password && <p className="text-[#FF5B70] mt-0.5">{errors.password.message}</p>}
            </div>
            <div>
              <label htmlFor="register-mobile-number" className="block text-[#94A3B8] mb-1">Mobile Number</label>
              <input id="register-mobile-number" {...register('mobile')} className="w-full rounded-xl bg-[#1B2333] border border-white/10 px-3 py-2 text-sm" />
              {errors.mobile && <p className="text-[#FF5B70] mt-0.5">{errors.mobile.message}</p>}
            </div>
          </div>
          <div>
            <label htmlFor="register-primary-account-type" className="block text-[#94A3B8] mb-1">Primary Account Type</label>
            <select id="register-primary-account-type" {...register('accountType')} className="w-full rounded-xl bg-[#1B2333] border border-white/10 px-3 py-2 text-sm">
              <option value="Individual">Individual</option>
              <option value="Parent / Family">Parent / Family</option>
              <option value="Business Owner">Business Owner</option>
            </select>
          </div>

          <button type="submit" className="w-full py-2.5 rounded-xl bg-[#38D9FF] text-[#080B12] font-bold text-sm inline-flex items-center justify-center gap-2">
            Continue to Onboarding <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="text-xs text-center text-[#94A3B8]">
          Already registered? <Link href="/login" className="text-[#38D9FF] hover:underline">Sign in</Link>
        </div>
      </div>
    </div>
  );
}

