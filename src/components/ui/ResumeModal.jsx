import React, { useEffect, useRef, useState } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import { Download, X } from 'lucide-react';
import 'react-pdf/dist/Page/TextLayer.css';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import resumeFile from '../../assets/resume.pdf';
import { useSystem } from '../../hooks/useSystem';

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker;

const FILE_NAME = 'Vrishank_Warrier_Resume.pdf';
const MAX_PAGE_WIDTH = 880;

// Resume viewer on a native <dialog> (focus trap, Esc to close, inert page behind it).
// This module is lazy-loaded, so react-pdf and the PDF worker only download when it is opened.
const ResumeModal = ({ onClose }) => {
  const { playClick } = useSystem();
  const dialogRef = useRef(null);
  const bodyRef = useRef(null);
  const downOnBackdrop = useRef(false);
  const [numPages, setNumPages] = useState(0);
  const [pageWidth, setPageWidth] = useState(0);
  const [failed, setFailed] = useState(false);

  // open as a modal on mount, lock page scroll while it is up
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // keep the page width in step with the dialog so the resume always fits
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const measure = () => setPageWidth(Math.min(MAX_PAGE_WIDTH, el.clientWidth - 32));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-label="Resume"
      onClose={onClose}
      // a press that starts and ends on the <dialog> itself (not its children) is a backdrop click
      onPointerDown={(e) => {
        downOnBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (downOnBackdrop.current && e.target === e.currentTarget) dialogRef.current?.close();
      }}
      data-lenis-prevent
      className="m-auto flex h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-[960px] flex-col overflow-hidden rounded-none bg-neutral-950 p-0 text-fg shadow-[0_30px_80px_-20px_rgba(0,0,0,1),0_0_60px_-20px_rgba(168,85,247,0.35)] backdrop:bg-black/80 backdrop:backdrop-blur-sm"
    >
      <div className="flex shrink-0 items-center justify-between bg-black px-4 py-2 font-mono text-[11px] uppercase tracking-[0.2em] text-gray-400">
        <span className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-400" />
          resume.pdf
        </span>
        <div className="flex items-center gap-5">
          <a
            href={resumeFile}
            download={FILE_NAME}
            onClick={playClick}
            className="flex items-center gap-2 transition-colors hover:text-fg"
          >
            <Download size={14} /> download
          </a>
          <button
            type="button"
            onClick={() => {
              playClick();
              dialogRef.current?.close();
            }}
            aria-label="Close resume"
            className="flex cursor-pointer items-center gap-2 transition-colors hover:text-fg"
          >
            esc <X size={14} />
          </button>
        </div>
      </div>

      <div ref={bodyRef} data-lenis-prevent className="min-h-0 flex-1 overflow-y-auto bg-neutral-900/60 py-4">
        {failed ? (
          <p className="px-6 py-16 text-center font-mono text-xs uppercase tracking-widest text-gray-400">
            Couldn&apos;t load the preview.{' '}
            <a href={resumeFile} download={FILE_NAME} className="text-fuchsia-400 underline">
              Download the PDF
            </a>
          </p>
        ) : (
          <Document
            file={resumeFile}
            onLoadSuccess={({ numPages: n }) => setNumPages(n)}
            onLoadError={() => setFailed(true)}
            loading={
              <p className="py-24 text-center font-mono text-xs uppercase tracking-widest text-gray-500">loading resume…</p>
            }
            error={null}
            className="flex flex-col items-center gap-4"
          >
            {pageWidth > 0 &&
              Array.from({ length: numPages }, (_, i) => (
                <Page
                  key={i + 1}
                  pageNumber={i + 1}
                  width={pageWidth}
                  className="shadow-[0_10px_40px_-10px_rgba(0,0,0,0.9)]"
                />
              ))}
          </Document>
        )}
      </div>
    </dialog>
  );
};

export default ResumeModal;
