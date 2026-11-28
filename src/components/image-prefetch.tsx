"use client";

import { useEffect } from "react";
import { prefetchImagesOnIntent } from "@/lib/prefetch-images";

export default function ImagePrefetch() {
  useEffect(() => prefetchImagesOnIntent(), []);
  return null;
}
