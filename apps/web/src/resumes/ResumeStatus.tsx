const errors:Record<string,string>={
 ACTIVE_CONTENT:'This document contains a blocked action, attachment or unsafe link. Export a new PDF without scripts or attachments, then upload it again.',
 ENCRYPTED_PDF:'This PDF is password protected. Export an unencrypted copy before uploading.',
 MALFORMED_DOCUMENT:'We could not read this document. Open it in your document editor and export a fresh PDF or DOCX.',
 INVALID_PDF:'The file does not contain a valid PDF. Export it as PDF rather than renaming its extension.',
 NO_USABLE_TEXT:'No usable text was found. You can enter and review your information manually.',
 STORAGE_UNAVAILABLE:'The private file is temporarily unavailable. Retry when offered, or contact the operator.',
 EXTRACTION_EXPIRED:'This extraction draft has expired. Upload a new document to start another review.',
 FILE_INTEGRITY:'The stored file failed its integrity check. Please contact the operator before uploading again.',
 DOCUMENT_LIMIT:'This document exceeds the processing limits. Use a PDF with at most 30 pages.',
 REVIEW_REQUIRED:'Extraction is complete. Review the information before confirming it.',
};
export function resumeMessage(code:string|null|undefined){return code?errors[code]??'This document could not complete processing. Review the status and retry when available, or export a fresh copy.':'';}
export function ResumeLifecycle({status}:{status:string}){
 const step=['uploaded','processing','needs_review','ready'].indexOf(status==='manual_review'?'needs_review':status);
 return <ol className="resume-lifecycle" aria-label="Processing lifecycle">{['Stored / queued','Processing','Your review','Ready to apply'].map((label,index)=><li key={label} className={index<step?'complete':index===step?'current':''} aria-current={index===step?'step':undefined}><span aria-hidden="true">{index<step?'✓':index+1}</span>{label}</li>)}</ol>;
}
