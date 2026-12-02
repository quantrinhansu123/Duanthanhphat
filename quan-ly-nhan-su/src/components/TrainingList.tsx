"use client";
import { useDisplayFormat } from "@/i18n/useDisplayFormat";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import WelderMultiSelect from "@/components/WelderMultiSelect";
import DateField from "@/components/DateField";
import MultiSelectMenu from "@/components/MultiSelectMenu";
import { Check, Clock, ClockCounterClockwise, PencilSimple, Play, Plus, TrashSimple, UploadSimple, Users, VideoCamera, Warning, X } from "@/components/icons";
import {
  deleteTrainingCourse,
  fetchCertificateGroups,
  fetchTrainingCourseDetail,
  fetchTrainingCourses,
  fetchTrainingPersonnelOptions,
  formatTotalTrainingHours,
  isTrainingAssetReferenced,
  parseTrainingVideoUrls,
  saveTrainingCourse,
  serializeTrainingVideoUrls,
  TRAINING_VIDEO_SLOT_COUNT,
  type CertificateGroupOption,
  type DbTrainingCourse,
  type TrainingPersonnelOption,
  type TrainingAsset,
} from "@/lib/trainingDb";
import { deleteCloudinaryAsset, uploadCloudinaryAsset } from "@/lib/cloudinaryClient";
import { useCatalogOptions } from "@/hooks/useSystemCatalogs";
import Pager, { usePaged } from "@/components/Pager";

/** Native confirm() dialogs bypass the DOM translator, so pick the language here. */
const isEnglish = () => document.documentElement.lang === "en";

const resultStyle: Record<string, string> = {
  Đạt: "bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs",
  "Không đạt": "bg-rose-50 text-rose-700 border border-rose-200 shadow-2xs",
  "Đang học": "bg-amber-50 text-amber-700 border border-amber-200 shadow-2xs",
};

const DEFAULT_THUMBNAIL =
  "https://images.unsplash.com/photo-1581094794329-c8112a89af12?auto=format&fit=crop&w=480&h=270&q=80";

function viToISO(value: string) {
  const m = value.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return "";
  const [, d, mo, y] = m;
  return `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
}

/** Một khóa có thể gắn 2–3 loại ray, lưu dạng "P50, UIC60". */
function parseRailTypes(value?: string | null): string[] {
  if (!value?.trim()) return [];
  return value
    .split(/[,;|/·]+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

function serializeRailTypes(values: string[]): string {
  return values.map((item) => item.trim()).filter(Boolean).join(", ");
}

function courseHasRailType(railType: string | undefined, filter: string) {
  if (filter === "Tất cả loại ray") return true;
  return parseRailTypes(railType).includes(filter);
}

/** Chuyển URL video (YouTube / Drive / file trực tiếp) sang dạng phát được trong modal. */
function resolveTrainingVideo(url: string): {
  kind: "youtube" | "drive" | "file" | "external";
  src: string;
} | null {
  const raw = url.trim();
  if (!raw) return null;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return { kind: "external", src: raw };
  }
  const host = parsed.hostname.replace(/^www\./, "").toLowerCase();

  if (host === "youtu.be") {
    const id = parsed.pathname.split("/").filter(Boolean)[0];
    if (id) return { kind: "youtube", src: `https://www.youtube.com/embed/${id}` };
  }
  if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
    const fromWatch = parsed.searchParams.get("v");
    const parts = parsed.pathname.split("/").filter(Boolean);
    const fromEmbed = parts[0] === "embed" || parts[0] === "shorts" || parts[0] === "live" ? parts[1] : "";
    const id = fromWatch || fromEmbed;
    if (id) return { kind: "youtube", src: `https://www.youtube.com/embed/${id}` };
  }

  if (host === "drive.google.com") {
    const fileMatch = parsed.pathname.match(/\/file\/d\/([^/]+)/);
    const id = fileMatch?.[1] || parsed.searchParams.get("id");
    if (id) return { kind: "drive", src: `https://drive.google.com/file/d/${id}/preview` };
  }

  const path = parsed.pathname.toLowerCase();
  if (/\.(mp4|webm|ogg|mov|m4v)(\?|$)/i.test(path) || host.includes("cloudinary.com") || host.includes("res.cloudinary.com")) {
    return { kind: "file", src: raw };
  }

  return { kind: "external", src: raw };
}

function TrainingVideoPlayer({ url, title }: { url: string; title: string }) {
  const resolved = resolveTrainingVideo(url);
  if (!resolved) {
    return (
      <div className="flex aspect-video items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-sm text-slate-500">
        Chưa có video bài giảng cho khóa này.
      </div>
    );
  }

  if (resolved.kind === "youtube" || resolved.kind === "drive") {
    return (
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-black shadow-2xs">
        <div className="relative aspect-video w-full">
          <iframe
            src={resolved.src}
            title={title}
            className="absolute inset-0 h-full w-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        </div>
      </div>
    );
  }

  if (resolved.kind === "file") {
    return (
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-black shadow-2xs">
        <video
          key={resolved.src}
          src={resolved.src}
          controls
          playsInline
          className="aspect-video w-full bg-black"
          preload="metadata"
        >
          Trình duyệt không phát được video này.
        </video>
      </div>
    );
  }

  return (
    <div className="flex aspect-video flex-col items-center justify-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 text-center">
      <VideoCamera size={28} className="text-[#0047AB]" weight="duotone" aria-hidden />
      <p className="text-sm text-slate-600">Không nhúng được link này trong trang. Mở tab mới để xem.</p>
      <a
        href={resolved.src}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0047AB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#00388A]"
      >
        <Play size={14} weight="fill" aria-hidden />
        Mở video
      </a>
    </div>
  );
}

function TrainingFormModal({
  initial,
  certGroups,
  personnel,
  onClose,
  onSubmitSuccess,
}: {
  initial?: DbTrainingCourse;
  certGroups: CertificateGroupOption[];
  personnel: TrainingPersonnelOption[];
  onClose: () => void;
  onSubmitSuccess: () => void;
}) {
  const isEdit = Boolean(initial);
  const railOptions = useCatalogOptions("Loại ray");
  const methodOptions = useCatalogOptions("Phương pháp hàn", "code");
  const [form, setForm] = useState({
    title: initial?.title ?? "",
    trainerName: initial?.trainer === "Chưa chỉ định" ? "" : initial?.trainer ?? "",
    date: initial ? viToISO(initial.date) : "",
    location: initial && initial.location !== "Chưa cập nhật" ? initial.location : "",
    result: initial?.result ?? "Đạt",
    description: initial?.description ?? "",
    topics: initial?.topics.join("\n") ?? "",
    certGroupId: initial?.certificateGroupId ?? "",
    manufacturerHours: initial?.manufacturerHours != null ? String(initial.manufacturerHours) : "",
    selfTrainingHours: initial?.selfTrainingHours != null ? String(initial.selfTrainingHours) : "",
    railTypes: parseRailTypes(initial?.railType),
    weldMethod: initial?.weldMethod ?? "",
    participantsCount:
      initial?.participantsCount != null ? String(initial.participantsCount) : "",
  });

  const computedDuration = formatTotalTrainingHours(form.manufacturerHours, form.selfTrainingHours);

  const [thumbnailUrl, setThumbnailUrl] = useState(initial?.thumbnail ?? DEFAULT_THUMBNAIL);
  const [cloudinaryPublicId, setCloudinaryPublicId] = useState(initial?.cloudinaryPublicId ?? "");
  const [assets, setAssets] = useState<TrainingAsset[]>(
    (initial?.assets ?? []).filter((a) => a.resourceType !== "video"),
  );
  const [uploadingImg, setUploadingImg] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const initialVideos = parseTrainingVideoUrls(initial?.videoUrl);
  const [videoUrls, setVideoUrls] = useState<string[]>(initialVideos.length > 0 ? initialVideos : [""]);
  const [videoUploadIndex, setVideoUploadIndex] = useState(0);
  const videoUploadIndexRef = useRef(0);

  const [attendeeList, setAttendeeList] = useState<{
    id: string;
    result: "Đạt" | "Không đạt" | "Đang học";
  }[]>(
    initial?.attendees?.map((a) => ({ id: a.id, result: a.result })) ?? [],
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoFileInputRef = useRef<HTMLInputElement>(null);

  const handleClose = useCallback(async () => {
    if (saving || uploadingImg || uploadingVideo) return;
    const initialIds = new Set((initial?.assets ?? []).map((asset) => asset.publicId));
    for (const asset of assets) {
      if (!initialIds.has(asset.publicId)) {
        await deleteCloudinaryAsset(asset.publicId, asset.resourceType);
      }
    }
    onClose();
  }, [assets, initial?.assets, onClose, saving, uploadingImg, uploadingVideo]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !saving && !uploadingImg && !uploadingVideo) void handleClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleClose, saving, uploadingImg, uploadingVideo]);

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleAssetUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    setUploadingImg(true);
    setError("");
    const uploaded: TrainingAsset[] = [];
    const errors: string[] = [];
    for (const file of files) {
      if (file.type.startsWith("video/")) {
        errors.push(`${file.name}: Dùng mục Link video bài giảng để thêm video.`);
        continue;
      }
      const uploadRes = await uploadCloudinaryAsset(file, "thanhphat/trainings");
      if (!uploadRes.result) {
        errors.push(`${file.name}: ${uploadRes.error || "Không tải được"}`);
        continue;
      }
      const asset: TrainingAsset = {
        publicId: uploadRes.result.public_id,
        secureUrl: uploadRes.result.secure_url,
        resourceType: uploadRes.result.resource_type || (file.type.startsWith("image/") ? "image" : "raw"),
        name: file.name,
        mimeType: file.type || undefined,
        bytes: uploadRes.result.bytes ?? file.size,
      };
      uploaded.push(asset);
      if (asset.resourceType === "image" && thumbnailUrl === DEFAULT_THUMBNAIL) {
        setThumbnailUrl(asset.secureUrl);
        setCloudinaryPublicId(asset.publicId);
      }
    }
    setAssets((current) => [...current, ...uploaded]);
    setUploadingImg(false);
    e.target.value = "";
    if (errors.length) setError(errors.join("\n"));
  }

  async function handleVideoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("video/")) {
      setError("Vui lòng chọn file video.");
      e.target.value = "";
      return;
    }
    setUploadingVideo(true);
    setError("");
    const uploadRes = await uploadCloudinaryAsset(file, "thanhphat/trainings");
    setUploadingVideo(false);
    e.target.value = "";
    if (uploadRes.result?.secure_url) {
      const url = uploadRes.result.secure_url;
      const slot = videoUploadIndexRef.current;
      setVideoUrls((current) => current.map((item, index) => (index === slot ? url : item)));
    } else {
      setError(uploadRes.error || "Không tải được video lên Cloudinary.");
    }
  }

  async function handleSubmit() {
    if (!form.title.trim() || !form.date.trim()) {
      setError("Vui lòng nhập tên khóa và ngày đào tạo.");
      return;
    }

    setSaving(true);
    setError("");

    const topicsArray = form.topics
      .split("\n")
      .flatMap((line) => line.split(","))
      .map((t) => t.trim())
      .filter(Boolean);

    const res = await saveTrainingCourse({
      id: initial?.id,
      title: form.title.trim(),
      date: form.date,
      duration: computedDuration,
      location: form.location.trim(),
      description: form.description.trim(),
      trainerName: form.trainerName.trim() || undefined,
      result: form.result,
      thumbnail: thumbnailUrl,
      cloudinaryPublicId,
      certificateGroupId: form.certGroupId || undefined,
      topics: topicsArray,
      manufacturerHours: Number(form.manufacturerHours) || 0,
      selfTrainingHours: Number(form.selfTrainingHours) || 0,
      participantsCount: attendeeList.length,
      videoUrl: serializeTrainingVideoUrls(videoUrls) ?? "",
      railType: serializeRailTypes(form.railTypes),
      weldMethod: form.weldMethod.trim(),
      attendees: attendeeList.map((a) => ({
        employeeId: a.id,
        result: a.result,
      })),
      assets,
    });

    setSaving(false);

    if (res.error) {
      setError(res.error);
      return;
    }

    if (initial?.cloudinaryPublicId && initial.cloudinaryPublicId !== cloudinaryPublicId) {
      const stillReferenced = await isTrainingAssetReferenced(initial.cloudinaryPublicId);
      if (!stillReferenced) await deleteCloudinaryAsset(initial.cloudinaryPublicId);
    }
    const retainedAssetIds = new Set(assets.map((asset) => asset.publicId));
    for (const removedAsset of initial?.assets ?? []) {
      if (retainedAssetIds.has(removedAsset.publicId)) continue;
      const stillReferenced = await isTrainingAssetReferenced(removedAsset.publicId);
      if (!stillReferenced) await deleteCloudinaryAsset(removedAsset.publicId, removedAsset.resourceType);
    }

    onSubmitSuccess();
    onClose();
  }

  const fieldClass =
    "mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs sm:text-sm text-slate-900 outline-hidden focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <button type="button" className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs" aria-label="Đóng" onClick={() => void handleClose()} />
      <div
        role="dialog"
        aria-modal="true"
        className="relative z-10 flex max-h-[90dvh] w-full max-w-[620px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl animate-in fade-in-50 zoom-in-95 duration-150"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-5 sm:px-6 py-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-[#0047AB]">Đào tạo &amp; chứng chỉ</div>
            <h2 className="mt-0.5 text-base sm:text-lg font-bold text-slate-900">
              {isEdit ? "Chỉnh sửa khóa đào tạo" : "Thêm khóa đào tạo mới"}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => void handleClose()}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors duration-150 cursor-pointer"
            aria-label="Đóng"
          >
            <X size={18} weight="bold" aria-hidden />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs sm:text-sm text-rose-700">
              {error}
            </div>
          )}

          {/* Ảnh đại diện & tài liệu khóa học */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-600">Ảnh &amp; tài liệu khóa học</label>
            <div className="mt-2 flex items-center gap-4">
              <div className="relative h-24 w-40 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-2xs">
                <Image src={thumbnailUrl} alt="Thumbnail" fill className="object-cover" />
              </div>
              <div className="flex flex-col gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt"
                  multiple
                  onChange={handleAssetUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingImg || uploadingVideo}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shadow-xs disabled:opacity-50"
                >
                  <UploadSimple size={14} weight="bold" />
                  {uploadingImg ? "Đang tải các tệp..." : "Thêm ảnh / tài liệu"}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setThumbnailUrl(DEFAULT_THUMBNAIL);
                    setCloudinaryPublicId("");
                  }}
                  className="text-left text-xs text-slate-500 hover:text-rose-600 cursor-pointer"
                >
                  Dùng ảnh mặc định
                </button>
              </div>
            </div>
            {assets.length > 0 && (
              <div className="mt-3 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                {assets.map((asset) => (
                  <div key={asset.publicId} className="flex items-center justify-between gap-3 rounded-md bg-white px-2.5 py-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <a
                        href={asset.secureUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="block truncate font-medium text-[#0047AB] underline"
                        title={asset.secureUrl}
                      >
                        {asset.secureUrl}
                      </a>
                      <div className="mt-0.5 truncate text-[10px] text-slate-500">{asset.name}</div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const existingAsset = initial?.assets.some((item) => item.publicId === asset.publicId);
                        if (!existingAsset) await deleteCloudinaryAsset(asset.publicId, asset.resourceType);
                        setAssets((current) => current.filter((item) => item.publicId !== asset.publicId));
                        if (cloudinaryPublicId === asset.publicId) {
                          setThumbnailUrl(DEFAULT_THUMBNAIL);
                          setCloudinaryPublicId("");
                        }
                      }}
                      className="shrink-0 font-semibold text-rose-600 hover:underline"
                    >
                      Xóa
                    </button>
                  </div>
                ))}
              </div>
            )}
            <p className="mt-1.5 text-[11px] text-slate-500">Chọn nhiều ảnh hoặc tài liệu trong một lần.</p>
          </div>

          <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold uppercase tracking-wider text-[#0047AB]">
                Link video bài giảng
              </label>
              <button
                type="button"
                disabled={videoUrls.length >= TRAINING_VIDEO_SLOT_COUNT || uploadingVideo || saving}
                onClick={() => setVideoUrls((current) => (current.length >= TRAINING_VIDEO_SLOT_COUNT ? current : [...current, ""]))}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#0047AB] bg-white px-2.5 text-xs font-semibold text-[#0047AB] hover:bg-blue-50 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus size={13} weight="bold" />
                Thêm video
              </button>
            </div>
            <input
              ref={videoFileInputRef}
              type="file"
              accept="video/*"
              className="hidden"
              onChange={(e) => void handleVideoUpload(e)}
            />
            <div className="mt-2 space-y-2">
              {videoUrls.map((url, index) => (
                <div key={index} className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    type="url"
                    className={`${fieldClass} mt-0 border-[#0047AB]/30 bg-white`}
                    value={url}
                    onChange={(e) => setVideoUrls((current) => current.map((item, itemIndex) => (itemIndex === index ? e.target.value : item)))}
                    placeholder={`Video ${index + 1} — https://...`}
                    disabled={uploadingVideo}
                  />
                  <button
                    type="button"
                    disabled={uploadingVideo || uploadingImg || saving}
                    onClick={() => {
                      videoUploadIndexRef.current = index;
                      setVideoUploadIndex(index);
                      videoFileInputRef.current?.click();
                    }}
                    className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#0047AB] bg-white px-3 text-xs font-semibold text-[#0047AB] hover:bg-blue-50 cursor-pointer shadow-2xs disabled:opacity-50"
                  >
                    <UploadSimple size={14} weight="bold" />
                    {uploadingVideo && videoUploadIndex === index ? "Đang tải…" : "Tải video"}
                  </button>
                  <button
                    type="button"
                    disabled={uploadingVideo || saving}
                    onClick={() => setVideoUrls((current) => {
                      const next = current.filter((_, itemIndex) => itemIndex !== index);
                      return next.length > 0 ? next : [""];
                    })}
                    className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg px-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                  >
                    Gỡ
                  </button>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-slate-600">
              Dán URL hoặc tải file. Tối đa {TRAINING_VIDEO_SLOT_COUNT} video.
            </p>
          </div>

          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-600">Tên khóa đào tạo *</label>
            <input
              type="text"
              className={fieldClass}
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
              placeholder="VD: Kỹ thuật hàn aluminothermic UIC60"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-600">Người đào tạo</label>
              <input
                type="text"
                className={fieldClass}
                value={form.trainerName}
                onChange={(e) => set("trainerName", e.target.value)}
                placeholder="Gõ tên người đào tạo"
              />
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-600">Ngày đào tạo *</label>
              <div className="mt-1">
                <DateField value={form.date} onChange={(v) => set("date", v)} />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-600">Phân loại ray</label>
              <MultiSelectMenu
                className="mt-1"
                buttonClassName="h-10 shadow-2xs"
                values={form.railTypes}
                onChange={(railTypes) => set("railTypes", railTypes)}
                options={railOptions.map((opt) => ({ value: opt, label: opt }))}
                allLabel="— Chọn loại ray —"
                searchPlaceholder="Tìm loại ray..."
              />
              <p className="mt-1.5 text-[11px] font-medium text-slate-500">
                Một khóa có thể chọn nhiều loại ray (ví dụ 2–3 loại).
              </p>
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-600">Công nghệ hàn</label>
              <select className={fieldClass} value={form.weldMethod} onChange={(e) => set("weldMethod", e.target.value)}>
                <option value="">— Chọn công nghệ —</option>
                {(methodOptions.length > 0 ? methodOptions : ["FBW", "ATW"]).map((opt) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Thời lượng (giờ) = NSX + tự đào tạo
              </label>
              <div
                className={`${fieldClass} flex items-center bg-slate-50 text-slate-800 font-mono font-semibold cursor-not-allowed`}
                aria-readonly="true"
              >
                {computedDuration} giờ
              </div>
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-600">Địa điểm</label>
              <input
                type="text"
                className={fieldClass}
                value={form.location}
                onChange={(e) => set("location", e.target.value)}
                placeholder="VD: Phòng đào tạo – Hà Nội"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Tổng giờ đào tạo NSX
              </label>
              <input
                type="number"
                min={0}
                step="0.5"
                className={fieldClass}
                value={form.manufacturerHours}
                onChange={(e) => set("manufacturerHours", e.target.value)}
                placeholder="VD: 112"
              />
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Tổng giờ tự đào tạo
              </label>
              <input
                type="number"
                min={0}
                step="0.5"
                className={fieldClass}
                value={form.selfTrainingHours}
                onChange={(e) => set("selfTrainingHours", e.target.value)}
                placeholder="VD: 64"
              />
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Tổng người tham gia
              </label>
              <div
                className={`${fieldClass} flex items-center bg-slate-50 text-slate-700 cursor-not-allowed`}
                aria-readonly="true"
              >
                {attendeeList.length}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                Tự động tính theo danh sách học viên bên dưới.
              </p>
            </div>
          </div>

          {/* Chọn chứng chỉ cấp sau đào tạo — tickbox từ danh mục Chứng chỉ */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-[#0047AB]">
              Chứng chỉ cấp sau đào tạo (Tự động cấp cho học viên Đạt)
            </label>
            <div className="mt-1.5 max-h-48 overflow-y-auto rounded-lg border border-slate-300 bg-white">
              <label className="flex cursor-pointer items-start gap-2.5 border-b border-slate-100 px-3 py-2.5 hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={!form.certGroupId}
                  onChange={() => set("certGroupId", "")}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[#0047AB]"
                />
                <span className="text-xs sm:text-sm text-slate-600">
                  Không cấp chứng chỉ sau khóa học
                </span>
              </label>
              {certGroups.length === 0 ? (
                <div className="px-3 py-4 text-xs text-slate-400">
                  Chưa có chứng chỉ trong danh mục. Thêm tại{" "}
                  <Link href="/chung-chi" className="font-semibold text-[#0047AB] hover:underline">
                    Quản lý chứng chỉ
                  </Link>
                  .
                </div>
              ) : (
                certGroups.map((cg) => {
                  const checked = form.certGroupId === cg.id;
                  return (
                    <label
                      key={cg.id}
                      className={`flex cursor-pointer items-start gap-2.5 border-b border-slate-100 px-3 py-2.5 last:border-b-0 hover:bg-slate-50 ${
                        checked ? "bg-blue-50/70" : ""
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => set("certGroupId", checked ? "" : cg.id)}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[#0047AB]"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs sm:text-sm font-semibold text-slate-900">
                          {cg.name}
                        </span>
                        {(cg.issuer || cg.code || cg.machine) && (
                          <span className="mt-0.5 block text-[11px] text-slate-500">
                            {[cg.code, cg.issuer, cg.machine].filter(Boolean).join(" · ")}
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
            {form.certGroupId && (
              <p className="mt-1.5 text-[11px] text-slate-500">
                Đã chọn:{" "}
                <strong className="text-[#0047AB]">
                  {certGroups.find((cg) => cg.id === form.certGroupId)?.name || "—"}
                </strong>
              </p>
            )}
          </div>

          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-600">Mô tả khóa học</label>
            <textarea
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 text-xs sm:text-sm text-slate-900 outline-hidden focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20"
              rows={2}
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
              placeholder="Mô tả mục tiêu, yêu cầu của khóa đào tạo..."
            />
          </div>

          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-600">Nội dung đào tạo (mỗi dòng một mục)</label>
            <textarea
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 text-xs sm:text-sm text-slate-900 outline-hidden focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20"
              rows={3}
              value={form.topics}
              onChange={(e) => set("topics", e.target.value)}
              placeholder="Quy định ATLĐ&#10;Quy trình hàn&#10;Thực hành hiện trường"
            />
          </div>

          {/* Chọn danh sách học viên */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Danh sách học viên ({attendeeList.length} người)
            </label>
            <div className="mt-1">
              <WelderMultiSelect
                selectedIds={attendeeList.map((a) => a.id)}
                onChange={(ids) => {
                  setAttendeeList((prev) => {
                    const removedPassed = prev.filter((a) => a.result === "Đạt" && !ids.includes(a.id));
                    if (removedPassed.length > 0) {
                      const names = removedPassed
                        .map((a) => personnel.find((p) => p.id === a.id)?.name || a.id)
                        .join(", ");
                      const confirmed = window.confirm(
                        isEnglish()
                          ? `Warning: you are deselecting trainees who currently have "Pass" (${names}). The certificates issued after training to these trainees will be revoked automatically. Are you sure you want to deselect them?`
                          : `Cảnh báo: Bạn đang bỏ chọn học viên đang "Đạt" (${names}). Chứng chỉ cấp sau đào tạo của học viên này sẽ tự động bị thu hồi. Bạn có chắc chắn muốn bỏ chọn không?`,
                      );
                      if (!confirmed) return prev;
                    }
                    const existingMap = new Map(prev.map((a) => [a.id, a.result]));
                    return ids.map((id) => ({
                      id,
                      result: existingMap.get(id) || "Đạt",
                    }));
                  });
                }}
                options={personnel.map((person) => ({
                  id: person.id,
                  name: person.name,
                  weldingId: person.code,
                  weldingTeam: person.team,
                }))}
                placeholder="Chọn học viên..."
                searchPlaceholder="Tìm nhân sự theo tên hoặc mã..."
              />
            </div>
            {attendeeList.length > 0 && (
              <div className="mt-2.5 max-h-40 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100 bg-slate-50/50 p-2">
                {attendeeList.map((att) => {
                  const person = personnel.find((item) => item.id === att.id);
                  return (
                    <div key={att.id} className="flex items-center justify-between py-1.5 px-2 text-xs">
                      <span className="font-semibold text-slate-800">
                        {person?.name || att.id} ({person?.code || "—"})
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-500">Kết quả:</span>
                        <select
                          value={att.result}
                          onChange={(e) => {
                            const newRes = e.target.value as "Đạt" | "Không đạt" | "Đang học";
                            if (att.result === "Đạt" && newRes !== "Đạt") {
                              const confirmed = window.confirm(
                                isEnglish()
                                  ? `Confirm result change: trainee "${person?.name || att.id}" currently has the result "Pass". If you change it to "${newRes === "Không đạt" ? "Fail" : "In progress"}", the certificate issued after the course will be revoked automatically. Are you sure you want to change it?`
                                  : `Xác nhận thay đổi kết quả: Học viên "${person?.name || att.id}" đang có kết quả "Đạt". Nếu đổi sang "${newRes}", chứng chỉ cấp sau khóa học sẽ tự động bị thu hồi. Bạn có chắc chắn muốn đổi không?`,
                              );
                              if (!confirmed) return;
                            }
                            setAttendeeList((prev) =>
                              prev.map((item) => (item.id === att.id ? { ...item, result: newRes } : item)),
                            );
                          }}
                          className="rounded border border-slate-300 bg-white px-2 py-0.5 font-semibold text-slate-700"
                        >
                          <option value="Đạt">Đạt</option>
                          <option value="Không đạt">Không đạt</option>
                          <option value="Đang học">Đang học</option>
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-slate-200 px-5 sm:px-6 py-3.5 bg-slate-50/80">
          <button
            type="button"
            onClick={() => void handleClose()}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving || uploadingImg || uploadingVideo}
            className="rounded-lg bg-[#0047AB] hover:bg-[#00388A] px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-xs transition-colors cursor-pointer disabled:opacity-60"
          >
            {saving ? "Đang lưu..." : isEdit ? "Lưu thay đổi" : "Tạo khóa học"}
          </button>
        </div>
      </div>
    </div>
  );
}

function TrainingDetailModal({
  course,
  onClose,
  onEdit,
}: {
  course: DbTrainingCourse;
  onClose: () => void;
  onEdit: () => void;
}) {
  const [tab, setTab] = useState<"info" | "video">("info");
  const videos = parseTrainingVideoUrls(course.videoUrl);
  const [activeVideo, setActiveVideo] = useState(0);
  const hasVideo = videos.length > 0;
  const playingUrl = videos[activeVideo] ?? videos[0] ?? "";

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <button type="button" className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs" aria-label="Đóng" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className="relative z-10 flex max-h-[94dvh] w-full max-w-[1100px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl animate-in fade-in-50 zoom-in-95 duration-150"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-5 sm:px-7 py-4 bg-white">
          <div className="min-w-0 pr-2">
            <div className="text-xs font-bold uppercase tracking-wider text-[#0047AB]">
              Khóa đào tạo · {course.date}
            </div>
            <h2 className="mt-0.5 text-lg sm:text-xl font-bold leading-snug text-slate-900">
              {course.title}
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shadow-2xs"
            >
              <PencilSimple size={14} weight="bold" />
              Chỉnh sửa
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              aria-label="Đóng"
            >
              <X size={18} weight="bold" />
            </button>
          </div>
        </div>

        <div
          className="flex shrink-0 gap-1 border-b border-slate-200 px-5 sm:px-7"
          role="tablist"
          aria-label="Chi tiết khóa đào tạo"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "info"}
            onClick={() => setTab("info")}
            className={`-mb-px border-b-2 px-3.5 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
              tab === "info"
                ? "border-[#0047AB] text-[#0047AB]"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            Thông tin
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "video"}
            onClick={() => setTab("video")}
            className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
              tab === "video"
                ? "border-[#0047AB] text-[#0047AB]"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Play size={15} weight={tab === "video" ? "fill" : "regular"} aria-hidden />
            Phát video
            {hasVideo ? (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
                  tab === "video" ? "bg-blue-50 text-[#0047AB]" : "bg-slate-100 text-slate-600"
                }`}
              >
                {videos.length}
              </span>
            ) : null}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-5">
          {tab === "video" ? (
            <div className="space-y-3">
              <TrainingVideoPlayer url={playingUrl} title={course.title} />
              {videos.length > 1 ? (
                <div className="flex flex-wrap gap-2">
                  {videos.map((url, index) => (
                    <button
                      key={`${url}-${index}`}
                      type="button"
                      onClick={() => setActiveVideo(index)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                        index === activeVideo
                          ? "border-[#0047AB] bg-blue-50 text-[#0047AB]"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      Video {index + 1}
                    </button>
                  ))}
                </div>
              ) : null}
              {hasVideo ? (
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="truncate max-w-full font-mono">{playingUrl}</span>
                  <a
                    href={playingUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 font-semibold text-[#0047AB] hover:underline"
                  >
                    Mở tab mới
                  </a>
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  Chưa gắn video. Bấm <strong>Chỉnh sửa</strong> rồi dán link hoặc tải video bài giảng.
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="relative aspect-video overflow-hidden rounded-xl bg-slate-100 border border-slate-200 shadow-2xs">
                <Image src={course.thumbnail} alt={course.title} fill className="object-cover" />
                <div className="absolute bottom-2.5 right-2.5 rounded bg-slate-900/80 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                  {course.duration} giờ
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${resultStyle[course.result] ?? resultStyle["Đạt"]}`}>
                  Kết quả: {course.result}
                </span>
                <span className="inline-flex items-center rounded-full bg-blue-50 text-[#0047AB] border border-blue-200 px-2.5 py-0.5 text-xs font-semibold">
                  {course.participantsCount} người tham gia
                </span>
                {course.railType ? (
                  <span className="inline-flex items-center rounded-full bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-0.5 text-xs font-semibold">
                    Loại ray: {course.railType}
                  </span>
                ) : null}
                {course.weldMethod ? (
                  <span className="inline-flex items-center rounded-full bg-slate-100 text-slate-700 border border-slate-200 px-2.5 py-0.5 text-xs font-semibold">
                    {course.weldMethod}
                  </span>
                ) : null}
                {course.certificateGroupName && (
                  <span className="inline-flex items-center rounded-full bg-purple-50 text-purple-700 border border-purple-200 px-2.5 py-0.5 text-xs font-semibold">
                    Cấp: {course.certificateGroupName}
                  </span>
                )}
                {hasVideo ? (
                  <button
                    type="button"
                    onClick={() => setTab("video")}
                    className="inline-flex items-center gap-1 rounded-full bg-[#0047AB] px-2.5 py-0.5 text-xs font-semibold text-white hover:bg-[#00388A] cursor-pointer"
                  >
                    <Play size={12} weight="fill" aria-hidden />
                    Phát video
                  </button>
                ) : null}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-xs sm:text-sm">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Thời lượng</div>
                  <div className="mt-1 font-semibold text-slate-800 font-mono">{course.duration} giờ</div>
                </div>
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Giờ đào tạo NSX</div>
                  <div className="mt-1 font-semibold text-slate-800 font-mono">{course.manufacturerHours} giờ</div>
                </div>
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Giờ tự đào tạo</div>
                  <div className="mt-1 font-semibold text-slate-800 font-mono">{course.selfTrainingHours} giờ</div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-xs sm:text-sm">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Người đào tạo</div>
                  <div className="mt-1 font-semibold text-slate-800">{course.trainer}</div>
                </div>
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Địa điểm</div>
                  <div className="mt-1 font-semibold text-slate-800">{course.location}</div>
                </div>
              </div>

              {course.description && (
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">Mô tả</div>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{course.description}</p>
                </div>
              )}

              {course.topics.length > 0 && (
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">Nội dung đào tạo</div>
                  <ul className="space-y-1 text-xs sm:text-sm text-slate-700">
                    {course.topics.map((tp, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-[#0047AB]">•</span>
                        <span>{tp}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {course.assets.length > 0 && (
                <div>
                  <div className="mb-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                    Tài liệu &amp; ảnh ({course.assets.length})
                  </div>
                  <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/60 p-2.5">
                    {course.assets.map((asset) => (
                      <a
                        key={asset.publicId}
                        href={asset.secureUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between gap-3 rounded-lg bg-white px-3 py-2 text-xs hover:bg-blue-50"
                        title={asset.secureUrl}
                      >
                        <span className="min-w-0 truncate font-semibold text-[#0047AB] underline">{asset.secureUrl}</span>
                        <span className="shrink-0 uppercase text-slate-400">{asset.resourceType}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                  <span>Danh sách học viên ({course.attendees?.length ?? 0} người)</span>
                </div>
                {(!course.attendees || course.attendees.length === 0) ? (
                  <div className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">
                    Chưa có danh sách học viên cho khóa này.
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200 overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase">
                        <tr>
                          <th className="px-3 py-2">Họ tên</th>
                          <th className="px-3 py-2">Loại</th>
                          <th className="px-3 py-2">Kết quả</th>
                          <th className="px-3 py-2">Chứng chỉ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {course.attendees.map((att) => (
                          <tr key={att.id} className="hover:bg-slate-50/60">
                            <td className="px-3 py-2">
                              <Link
                                href="/ho-so-tho-han"
                                className="font-semibold text-slate-900 hover:text-[#0047AB] hover:underline"
                              >
                                {att.name}
                              </Link>
                              <div className="text-[11px] text-slate-400 font-mono">{att.weldingId}</div>
                            </td>
                            <td className="px-3 py-2 text-slate-600">{att.role}</td>
                            <td className="px-3 py-2">
                              <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${resultStyle[att.result] ?? ""}`}>
                                {att.result}
                              </span>
                            </td>
                            <td className="px-3 py-2">
                              {att.certificateName ? (
                                <Link
                                  href={`/chung-chi?certificateId=${att.certificateId || ""}`}
                                  className="font-semibold text-[#0047AB] hover:underline"
                                >
                                  {att.certificateName}
                                </Link>
                              ) : (
                                <span className="text-slate-400">Chưa cấp</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end border-t border-slate-200 px-5 sm:px-7 py-3 bg-slate-50">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}

export default function TrainingList() {
  const { locale } = useDisplayFormat();
  const [resultFilter, setResultFilter] = useState("Tất cả kết quả");
  const [railFilter, setRailFilter] = useState("Tất cả loại ray");
  const [methodFilter, setMethodFilter] = useState("Tất cả công nghệ");
  const railFilterOptions = useCatalogOptions("Loại ray");
  const methodFilterOptions = useCatalogOptions("Phương pháp hàn", "code");
  const [courses, setCourses] = useState<DbTrainingCourse[]>([]);
  const [certGroups, setCertGroups] = useState<CertificateGroupOption[]>([]);
  const [personnel, setPersonnel] = useState<TrainingPersonnelOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [detail, setDetail] = useState<DbTrainingCourse | null>(null);
  const [openAdd, setOpenAdd] = useState(false);
  const [editing, setEditing] = useState<DbTrainingCourse | null>(null);
  const [toast, setToast] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<DbTrainingCourse | null>(null);

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2500);
  }

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [cRes, cgRes, personnelRes] = await Promise.all([
        fetchTrainingCourses(),
        fetchCertificateGroups(),
        fetchTrainingPersonnelOptions(),
      ]);
      setCourses(cRes.courses);
      setCertGroups(cgRes);
      setPersonnel(personnelRes);
      setLoadError(cRes.error || "");
    } catch (error) {
      setCourses([]);
      setLoadError(error instanceof Error ? error.message : "Không tải được dữ liệu đào tạo");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filtered = useMemo(() => {
    const base = courses.filter((c) => {
      const matchResult = resultFilter === "Tất cả kết quả" || c.result === resultFilter;
      const matchRail = courseHasRailType(c.railType, railFilter);
      const matchMethod = methodFilter === "Tất cả công nghệ" || (c.weldMethod || "") === methodFilter;
      return matchResult && matchRail && matchMethod;
    });
    // Mặc định sắp theo ngày đào tạo mới nhất -> cũ nhất (khóa chưa có ngày xếp cuối).
    return [...base].sort((a, b) => {
      if (a.dateIso && b.dateIso) return b.dateIso.localeCompare(a.dateIso);
      if (a.dateIso) return -1;
      if (b.dateIso) return 1;
      return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
    });
  }, [courses, resultFilter, railFilter, methodFilter]);
  const paged = usePaged(filtered, 12);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, c) => {
        acc.manufacturerHours += Number(c.manufacturerHours) || 0;
        acc.selfTrainingHours += Number(c.selfTrainingHours) || 0;
        acc.participants += Number(c.participantsCount) || 0;
        return acc;
      },
      { manufacturerHours: 0, selfTrainingHours: 0, participants: 0 },
    );
  }, [filtered]);

  async function openDetailModal(c: DbTrainingCourse) {
    const res = await fetchTrainingCourseDetail(c.id);
    if (res.error || !res.course) {
      showToast(res.error || "Không tải được chi tiết khóa đào tạo.");
      return;
    }
    setDetail(res.course);
  }

  async function openEditModal(c: DbTrainingCourse) {
    const res = await fetchTrainingCourseDetail(c.id);
    if (res.error || !res.course) {
      showToast(res.error || "Không tải được dữ liệu khóa đào tạo để chỉnh sửa.");
      return;
    }
    setEditing(res.course);
  }

  async function handleDeleteCourse(course: DbTrainingCourse) {
    setDeletingId(course.id);
    const res = await deleteTrainingCourse(course.id);
    if (res.success) {
      const assets = new Map<string, TrainingAsset>();
      for (const asset of course.assets) assets.set(asset.publicId, asset);
      if (course.cloudinaryPublicId) {
        assets.set(course.cloudinaryPublicId, {
          publicId: course.cloudinaryPublicId,
          secureUrl: course.thumbnail,
          resourceType: "image",
          name: "Ảnh khóa đào tạo",
        });
      }
      for (const asset of assets.values()) {
        if (!(await isTrainingAssetReferenced(asset.publicId))) {
          await deleteCloudinaryAsset(asset.publicId, asset.resourceType);
        }
      }
      setDetail((current) => (current?.id === course.id ? null : current));
      setEditing((current) => (current?.id === course.id ? null : current));
      showToast("Đã xóa khóa đào tạo.");
      await loadData();
    } else {
      showToast(res.error || "Không thể xóa khóa đào tạo.");
    }
    setDeletingId(null);
  }

  async function confirmDelete() {
    if (!pendingDelete || deletingId !== null) return;
    await handleDeleteCourse(pendingDelete);
    setPendingDelete(null);
  }

  return (
    <main className="w-full px-4 sm:px-6 pb-8">
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs sm:text-sm font-medium text-white shadow-xl">
          <Check size={16} weight="bold" className="text-emerald-400" />
          {toast}
        </div>
      )}

      {/* Tổng hợp */}
      {!loading && !loadError && (
        <div className="mb-4 grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Tổng giờ NSX đào tạo
              </div>
              <div className="mt-1 text-2xl font-bold font-mono text-slate-900">
                {totals.manufacturerHours.toLocaleString(locale)}
                <span className="ml-1 text-sm font-semibold text-slate-400">giờ</span>
              </div>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 border border-blue-100 text-[#0047AB]">
              <Clock size={22} weight="bold" />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Tổng giờ nội bộ đào tạo
              </div>
              <div className="mt-1 text-2xl font-bold font-mono text-slate-900">
                {totals.selfTrainingHours.toLocaleString(locale)}
                <span className="ml-1 text-sm font-semibold text-slate-400">giờ</span>
              </div>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 border border-amber-100 text-amber-500">
              <ClockCounterClockwise size={22} weight="bold" />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Tổng lượt người tham gia
              </div>
              <div className="mt-1 text-2xl font-bold font-mono text-slate-900">
                {totals.participants.toLocaleString(locale)}
                <span className="ml-1 text-sm font-semibold text-slate-400">người</span>
              </div>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-600">
              <Users size={22} weight="bold" />
            </div>
          </div>
        </div>
      )}

      {/* Thanh tìm kiếm & Thêm mới */}
      {loadError && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          Không tải được dữ liệu đào tạo: {loadError}
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-end gap-x-3 gap-y-2.5 rounded-xl border border-slate-200/80 bg-white p-3 shadow-xs sm:p-4">
        <label className="flex w-full flex-col gap-1 text-[11px] font-semibold leading-4 text-slate-500 sm:w-48">
          Kết quả
          <select
            value={resultFilter}
            onChange={(e) => setResultFilter(e.target.value)}
            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 shadow-2xs outline-hidden focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 cursor-pointer sm:text-sm"
          >
            {["Tất cả kết quả", "Đạt", "Không đạt", "Đang học"].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        <label className="flex w-full flex-col gap-1 text-[11px] font-semibold leading-4 text-slate-500 sm:w-48">
          Công nghệ
          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 shadow-2xs outline-hidden focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 cursor-pointer sm:text-sm"
            aria-label="Lọc theo công nghệ hàn"
          >
            {["Tất cả công nghệ", ...(methodFilterOptions.length ? methodFilterOptions : ["FBW", "ATW"])].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        <label className="flex w-full flex-col gap-1 text-[11px] font-semibold leading-4 text-slate-500 sm:w-48">
          Loại ray
          <select
            value={railFilter}
            onChange={(e) => setRailFilter(e.target.value)}
            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 shadow-2xs outline-hidden focus:border-[#0047AB] focus:ring-2 focus:ring-[#0047AB]/20 cursor-pointer sm:text-sm"
            aria-label="Lọc theo loại ray"
          >
            {["Tất cả loại ray", ...railFilterOptions].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        <div className="flex h-10 shrink-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setOpenAdd(true)}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#0047AB] px-4 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#00388A] cursor-pointer sm:text-sm"
          >
            <Plus size={16} weight="bold" />
            Thêm khóa đào tạo
          </button>
          <span className="whitespace-nowrap text-xs text-slate-500 sm:text-sm">
            <strong className="font-mono font-semibold tabular-nums text-slate-900">{filtered.length}</strong> bản ghi
          </span>
        </div>
      </div>

      {/* Grid danh sách khóa học */}
      {loading ? (
        <div className="p-12 text-center text-slate-400 text-sm">Đang tải danh sách khóa đào tạo từ cơ sở dữ liệu...</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-400">
          Không tìm thấy khóa đào tạo nào phù hợp.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {paged.rows.map((c) => {
            const courseVideos = parseTrainingVideoUrls(c.videoUrl);
            return (
            <div
              key={c.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs hover:shadow-md transition-all duration-200"
            >
              <div
                className="relative aspect-video w-full overflow-hidden bg-slate-100 cursor-pointer group"
                onClick={() => openDetailModal(c)}
              >
                <Image
                  src={c.thumbnail}
                  alt={c.title}
                  fill
                  className="object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute top-2.5 left-2.5">
                  <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${resultStyle[c.result] ?? resultStyle["Đạt"]}`}>
                    {c.result}
                  </span>
                </div>
                <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
                  {courseVideos[0] ? (
                    <a
                      href={courseVideos[0]}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="rounded bg-[#0047AB]/90 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-[#00388A]"
                    >
                      Video{courseVideos.length > 1 ? ` ${courseVideos.length}` : ""}
                    </a>
                  ) : null}
                  <div className="rounded bg-slate-900/80 px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                    {c.duration} giờ
                  </div>
                </div>
              </div>

              <div className="flex flex-1 flex-col p-4 sm:p-5">
                <div className="text-xs font-bold uppercase tracking-wider text-[#0047AB]">
                  {c.date}
                </div>
                <h3
                  onClick={() => openDetailModal(c)}
                  className="mt-1 font-bold text-slate-900 hover:text-[#0047AB] transition-colors cursor-pointer line-clamp-2"
                >
                  {c.title}
                </h3>
                <p className="mt-1.5 text-xs text-slate-500 line-clamp-2 leading-relaxed flex-1">
                  {c.description || "Chưa có mô tả chi tiết khóa học."}
                </p>

                <div className="mt-4 pt-3 border-t border-slate-100 space-y-2 text-xs text-slate-500">
                  <div className="flex items-center justify-between gap-2">
                    <span>HLV: <strong className="text-slate-700">{c.trainer}</strong></span>
                    <span>
                      <strong className="text-slate-900 font-mono">{c.participantsCount}</strong> người tham gia
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] leading-snug">
                    <div>
                      <div className="text-slate-400 font-semibold uppercase tracking-wide">Giờ NSX</div>
                      <div className="mt-0.5 font-mono font-semibold text-slate-800">{c.manufacturerHours} giờ</div>
                    </div>
                    <div>
                      <div className="text-slate-400 font-semibold uppercase tracking-wide">Tự đào tạo</div>
                      <div className="mt-0.5 font-mono font-semibold text-slate-800">{c.selfTrainingHours} giờ</div>
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openDetailModal(c)}
                    className="flex-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 py-1.5 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
                  >
                    Xem chi tiết
                  </button>
                  <button
                    type="button"
                    onClick={() => void openEditModal(c)}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#0047AB] transition-colors cursor-pointer"
                    title="Chỉnh sửa"
                  >
                    <PencilSimple size={15} weight="bold" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(c)}
                    disabled={deletingId === c.id}
                    className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50 transition-colors cursor-pointer"
                    title="Xóa khóa đào tạo"
                    aria-label={`Xóa khóa đào tạo ${c.title}`}
                  >
                    <TrashSimple size={15} weight="bold" />
                  </button>
                </div>
              </div>
            </div>
            );
          })}
          <div className="col-span-full"><Pager {...paged.pagerProps} /></div>
        </div>
      )}

      {/* Popup xác nhận xóa */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-title"
          onClick={() => deletingId === null && setPendingDelete(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-5 sm:p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600">
                <Warning size={22} weight="bold" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 id="confirm-delete-title" className="text-base font-bold text-slate-900">
                  Xóa khóa đào tạo?
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  Khóa đào tạo <strong className="font-semibold text-slate-900">“{pendingDelete.title}”</strong> và toàn bộ
                  danh sách học viên của khóa sẽ bị xóa. Thao tác này không thể hoàn tác.
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                disabled={deletingId !== null}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void confirmDelete()}
                disabled={deletingId !== null}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <TrashSimple size={15} weight="bold" />
                {deletingId !== null ? "Đang xóa..." : "Xóa khóa đào tạo"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal chi tiết khóa học */}
      {detail && (
        <TrainingDetailModal
          course={detail}
          onClose={() => setDetail(null)}
          onEdit={() => {
            const current = detail;
            setDetail(null);
            setEditing(current);
          }}
        />
      )}

      {/* Modal thêm mới */}
      {openAdd && (
        <TrainingFormModal
          certGroups={certGroups}
          personnel={personnel}
          onClose={() => setOpenAdd(false)}
          onSubmitSuccess={() => {
            showToast("Đã tạo khóa đào tạo thành công!");
            void loadData();
          }}
        />
      )}

      {/* Modal chỉnh sửa */}
      {editing && (
        <TrainingFormModal
          initial={editing}
          certGroups={certGroups}
          personnel={personnel}
          onClose={() => setEditing(null)}
          onSubmitSuccess={() => {
            showToast("Đã cập nhật khóa đào tạo!");
            void loadData();
          }}
        />
      )}
    </main>
  );
}
