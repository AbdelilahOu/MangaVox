import { useParams } from "@solidjs/router";

import { VoicesScreen } from "~/features/voices";

export default function VolumeVoicesPage() {
  const params = useParams<{ volumeId: string }>();
  return <VoicesScreen volumeId={params.volumeId} />;
}
