import { useParams } from "@solidjs/router";

import { ReaderScreen } from "~/features/reader";

export default function ChapterReaderPage() {
  const params = useParams<{ chapterId: string }>();
  return <ReaderScreen chapterId={params.chapterId} />;
}
