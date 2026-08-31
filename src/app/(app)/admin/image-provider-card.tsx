import { saveImageSettings } from "@/lib/admin/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Image provider form. A second, independent provider — a different service
 * from the analysis model, configured only here (there is no IMAGE_API_* env
 * fallback on purpose). The stored key never comes back to the client: the page
 * passes `hasKey` and nothing else.
 */
export function ImageProviderCard({
  baseUrl,
  model,
  hasKey,
}: {
  baseUrl: string | null;
  model: string | null;
  hasKey: boolean;
}) {
  return (
    <form action={saveImageSettings} className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="image_api_base_url">Base URL</Label>
        <Input
          id="image_api_base_url"
          name="image_api_base_url"
          dir="ltr"
          defaultValue={baseUrl ?? ""}
          placeholder="https://api.example.com/v1"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="image_api_model_name">Model name</Label>
        <Input
          id="image_api_model_name"
          name="image_api_model_name"
          dir="ltr"
          defaultValue={model ?? ""}
          placeholder="gpt-image-1"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="image_api_key">API key</Label>
        <Input
          id="image_api_key"
          name="image_api_key"
          type="password"
          dir="ltr"
          autoComplete="off"
          placeholder="sk-…"
        />
        <p className="text-xs text-muted-foreground">
          {hasKey
            ? "A key is stored. Type a new one to replace it."
            : "No key stored yet. The studio renders without plates until one is."}
        </p>
      </div>
      <Button type="submit">Save image provider</Button>
    </form>
  );
}
