<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="utf-8"/>
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
    <title>${previewTitle?html}</title>
    <style>
        * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
        }

        html,
        body {
            width: 100%;
            height: 100%;
            overflow: hidden;
            background: #f5f8fc;
            color: #10213d;
            font-family: "Microsoft YaHei", "PingFang SC", sans-serif;
        }

        .preview-loading {
            position: fixed;
            inset: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: max(24px, env(safe-area-inset-top)) max(18px, env(safe-area-inset-right)) max(24px, env(safe-area-inset-bottom)) max(18px, env(safe-area-inset-left));
            background:
                radial-gradient(circle at center, rgba(52, 120, 246, 0.08) 0, rgba(52, 120, 246, 0.04) 130px, rgba(245, 248, 252, 0) 300px),
                #f5f8fc;
            z-index: 2;
        }

        .preview-loading-card {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 16px;
            min-height: 96px;
        }

        .preview-spinner {
            position: relative;
            width: 44px;
            height: 44px;
            border-radius: 50%;
            background: conic-gradient(from 20deg, #2f76ff 0deg, #72a7ff 82deg, rgba(118, 167, 255, 0.18) 132deg, rgba(118, 167, 255, 0.18) 360deg);
            box-shadow: 0 8px 22px rgba(52, 120, 246, 0.12);
            animation: preview-spin 0.9s linear infinite;
            flex: 0 0 auto;
        }

        .preview-spinner::before {
            content: "";
            position: absolute;
            inset: 7px;
            border-radius: 50%;
            background: #f5f8fc;
            box-shadow: inset 0 0 0 1px rgba(52, 120, 246, 0.04);
        }

        .preview-loading-text {
            font-size: 18px;
            line-height: 1.5;
            font-weight: 400;
            color: #10213d;
            letter-spacing: 0.01em;
            white-space: nowrap;
        }

        .preview-frame {
            position: fixed;
            inset: 0;
            width: 100%;
            height: 100%;
            border: 0;
            display: block;
            background: #fff;
            z-index: 1;
        }

        @keyframes preview-spin {
            to {
                transform: rotate(360deg);
            }
        }

        @media (max-width: 520px) {
            .preview-loading-card {
                flex-direction: column;
                justify-content: center;
                gap: 14px;
                text-align: center;
            }

            .preview-spinner {
                width: 40px;
                height: 40px;
            }

            .preview-loading-text {
                font-size: 16px;
                white-space: normal;
            }
        }
    </style>
</head>
<body>
<div id="previewLoading" class="preview-loading" role="status" aria-live="polite">
    <div class="preview-loading-card">
        <div class="preview-spinner" aria-hidden="true"></div>
        <div class="preview-loading-text">文件加载中，请稍后</div>
    </div>
</div>
<iframe id="previewFrame" class="preview-frame" title="文件预览" data-src="${previewFrameUrl?html}"></iframe>
<script>
    (function () {
        var loading = document.getElementById('previewLoading');
        var frame = document.getElementById('previewFrame');

        frame.onload = function () {
            loading.style.display = 'none';
        };

        // The direct preview URL preserves the original query string and adds
        // only the internal flag that prevents recursive loading shells.
        frame.src = frame.getAttribute('data-src');
    })();
</script>
</body>
</html>
