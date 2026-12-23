import React from 'react';

export function VideoCardSkeleton() {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#12161C] overflow-hidden">
      <div className="aspect-video w-full wn-shimmer" />
      <div className="p-3.5 flex gap-3">
        <div className="w-9 h-9 rounded-full wn-shimmer shrink-0" />
        <div className="flex-1 space-y-2">
          <div className="h-4 w-5/6 rounded wn-shimmer" />
          <div className="h-3 w-1/2 rounded wn-shimmer" />
          <div className="h-3 w-2/3 rounded wn-shimmer" />
        </div>
      </div>
    </div>
  );
}

export function VideoGridSkeleton({ count = 8 }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
      {Array.from({ length: count }).map((_, index) => (
        <VideoCardSkeleton key={index} />
      ))}
    </div>
  );
}
