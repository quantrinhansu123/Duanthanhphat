import { findNavMeta } from "@/data/navigation";
import { childIcons } from "@/data/navigationIcons";
import { useLanguage } from "@/i18n/LanguageProvider";

const workflowIds = ["nhat-ky-han", "quan-ly-kho", "quan-ly-bai-ray-moi", "bien-ban-moi-han", "danh-sach-may", "kiem-tra-may-truoc-ca"];

type RailWeldingPlantProps = {
  canView: (id: string) => boolean;
  onNavigate: (id: string) => void;
};

export default function RailWeldingPlant({ canView, onNavigate }: RailWeldingPlantProps) {
  const { lang } = useLanguage();
  const availableIds = workflowIds.filter(canView);

  return (
    <div className="w-full px-4 pb-8 sm:px-6">
      {availableIds.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
          {lang === "en" ? "Your account has no access to the linked workflows." : "Tài khoản của bạn chưa có quyền truy cập các chức năng liên quan."}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {availableIds.map((id) => {
            const meta = findNavMeta(id);
            if (!meta) return null;
            const Icon = childIcons[id];

            return (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                className="flex min-h-28 flex-col items-center justify-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-center transition-colors hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                  <Icon size={26} aria-hidden />
                </span>
                <span className="text-sm font-semibold text-slate-900">
                  {lang === "en" ? meta.titleEn : meta.title}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
