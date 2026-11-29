import { useContext, useState, type ComponentPropsWithoutRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import type { ExtraProps } from 'react-markdown'
import { ImagePreview } from '@/components/ImagePreview'
import { MAX_MARKDOWN_IMAGE_BYTES } from '@/lib/markdown-file-assets'
import { createApi, fileErrorKey } from '../lib/api'
import { LinkContext, resolveSessionImage, type MarkdownFiles } from '../lib/markdown-files'
import { useExpandedContent } from './ContentDialog'

async function readImage(files: MarkdownFiles, path: string, mime: string) {
  const result = await createApi(files.scope).readSessionFile(files.sessionId, path, MAX_MARKDOWN_IMAGE_BYTES)
  if (result?.error === 'File is too large to display inline') throw new Error('RESPONSE_TOO_LARGE')
  if (result?.success !== true || typeof result.content !== 'string' || !result.content)
    throw new Error('FILE_UNAVAILABLE')
  // Older Hubs can omit size or ignore maxBytes. Check the actual payload too.
  const content = result.content
  const padding = content.endsWith('==') ? 2 : content.endsWith('=') ? 1 : 0
  const size = Math.floor((content.length * 3) / 4) - padding
  if (size > MAX_MARKDOWN_IMAGE_BYTES || (result.size ?? 0) > MAX_MARKDOWN_IMAGE_BYTES)
    throw new Error('RESPONSE_TOO_LARGE')
  return { src: `data:${mime};base64,${content}`, size }
}

function WorkspaceImage({
  files,
  path,
  mime,
  alt,
  title,
}: {
  files: MarkdownFiles
  path: string
  mime: string
  alt?: string
  title?: string
}) {
  const { t } = useTranslation()
  const expanded = useExpandedContent()
  const [thumbnail, setThumbnail] = useState<'loading' | 'ready' | 'failed'>('loading')
  const image = useQuery({
    queryKey: ['markdown-image', files.scope, files.sessionId, files.workspacePath, path],
    queryFn: () => readImage(files, path, mime),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  })
  const fileName = path.split('/').pop() || path
  const label = alt?.trim() || fileName
  if (image.isFetching || image.isPending)
    return (
      <span className="muted" title={t('Loading…')}>
        [{label}]
      </span>
    )
  if (image.isError || thumbnail === 'failed')
    return (
      <span className="markdown-image-error">
        [{label}] {t(image.isError ? fileErrorKey(image.error) : 'Image unavailable')}
        <button
          type="button"
          data-hapi-share-export-exclude="true"
          onClick={() => {
            setThumbnail('loading')
            void image.refetch()
          }}
        >
          {t('Retry')}
        </button>
      </span>
    )
  return (
    <ImagePreview
      src={image.data.src}
      fileName={fileName}
      fileSize={image.data.size}
      label={label}
      galleryId={JSON.stringify(['markdown', files.scope, files.sessionId, files.currentFile, expanded])}
      disabled={thumbnail !== 'ready'}
      loading="lazy"
      thumbnailProps={{ title }}
      buttonClassName="markdown-image-trigger"
      imageClassName="media-image"
      onThumbnailLoad={() => setThumbnail('ready')}
      onThumbnailError={() => setThumbnail('failed')}
    />
  )
}

export function MarkdownImage({ src, alt, title, node }: ComponentPropsWithoutRef<'img'> & ExtraProps) {
  const { files } = useContext(LinkContext)
  const { t } = useTranslation()
  const reference = node?.data?.sessionImagePath ?? (typeof src === 'string' ? src : '')
  const image = resolveSessionImage(reference, files)
  if (!files || !image)
    return (
      <span className="muted" title={reference}>
        [{alt || t('Image unavailable')}]
      </span>
    )
  return (
    <WorkspaceImage
      key={JSON.stringify([files.scope, files.sessionId, files.workspacePath, image.path])}
      files={files}
      path={image.path}
      mime={image.mime}
      alt={alt}
      title={title}
    />
  )
}
