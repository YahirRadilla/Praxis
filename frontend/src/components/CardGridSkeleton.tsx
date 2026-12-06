import Skeleton from "./Skeleton";
import { CARD_SHADOW } from "../utils/statusStyles";

interface CardGridSkeletonProps {
  /** Height of the colored band at the top of the real cards. */
  bandHeight: number;
  count?: number;
}

/**
 * Placeholder grid shaped like the project/challenge cards. It reserves the
 * cards' space while the list loads, so the footer doesn't jump down when
 * the data arrives (that jump counted as layout shift / CLS in Lighthouse).
 */
function CardGridSkeleton({ bandHeight, count = 3 }: CardGridSkeletonProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className={`flex flex-col bg-paper-raised border border-rule rounded-xl overflow-hidden ${CARD_SHADOW}`}
        >
          <Skeleton height={bandHeight} className="rounded-none" />
          <div className="flex flex-col gap-2 p-4">
            <Skeleton height={18} width="70%" shape="text" />
            <Skeleton height={14} shape="text" />
            <Skeleton height={14} width="85%" shape="text" />
            <Skeleton height={24} width={96} shape="text" className="mt-1" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default CardGridSkeleton;
