import {z} from 'zod';
import {profileWriteSchema} from './profiles.js';
export const resumeConfirmSchema=z.object({expectedProfileVersion:z.number().int().min(0),expectedResumeVersion:z.number().int().positive(),correctedProfile:profileWriteSchema.omit({expectedVersion:true})}).strict();
export const resumeVersionSchema=z.object({expectedResumeVersion:z.number().int().positive()}).strict();
export const resumeStateSchema=z.object({id:z.string().uuid(),originalFilename:z.string(),status:z.enum(['uploaded','processing','needs_review','ready','failed','manual_review']),version:z.number().int(),safeFile:z.boolean(),safeErrorCode:z.string().nullable(),createdAt:z.string(),reviewedAt:z.string().nullable(),retryAvailable:z.boolean(),warnings:z.array(z.string())});
export const extractionSchema=z.object({proposedProfile:z.record(z.string(),z.unknown()),evidence:z.record(z.string(),z.unknown()),parserVersion:z.string(),warnings:z.array(z.string())});
export type ResumeState=z.infer<typeof resumeStateSchema>;
export type Extraction=z.infer<typeof extractionSchema>;
