(function (window, document) {
    "use strict";

    var DAY_MS = 24 * 60 * 60 * 1000;
    var EXCEL_EPOCH_1900 = Date.UTC(1899, 11, 30);
    var EMU_PER_PIXEL = 9525;
    var DEFAULT_DATE_FORMAT = "yyyy\"年\"m\"月\"d\"日\"";
    var DISPIMG_REG = /(?:_xlfn\.)?DISPIMG\s*\(\s*"([^"]+)"/i;

    function pad(value, length) {
        var text = String(Math.abs(value));
        while (text.length < length) {
            text = "0" + text;
        }
        return text;
    }

    function decodeHtml(text) {
        var div = document.createElement("div");
        div.innerHTML = text;
        return div.textContent || div.innerText || text;
    }

    function normalizeFormat(format) {
        if (!format || typeof format !== "string") {
            return "";
        }
        var text = decodeHtml(format);
        text = text.split(";")[0] || text;
        text = text.replace(/\[[^\]]*]/g, "");
        text = text.replace(/\\(.)/g, "$1");
        text = text.replace(/_./g, "");
        text = text.replace(/\*./g, "");
        text = text.replace(/"([^"]*)"/g, "$1");
        return text;
    }

    function isDateFormat(format) {
        var text = normalizeFormat(format);
        if (!text) {
            return false;
        }
        var lower = text.toLowerCase();
        if (/[ymdhHsS]/.test(text) || /[年月日时分秒]/.test(text)) {
            return true;
        }
        return lower.indexOf("am/pm") > -1;
    }

    function excelSerialToDate(value) {
        var numeric = Number(value);
        if (!isFinite(numeric)) {
            return null;
        }
        return new Date(EXCEL_EPOCH_1900 + numeric * DAY_MS);
    }

    function formatDate(date, format) {
        var text = normalizeFormat(format);
        if (!text) {
            return "";
        }
        var hasAmPm = /am\/pm/i.test(text);
        var hour24 = date.getUTCHours();
        var hour12 = hour24 % 12 || 12;
        var values = {
            yyyy: date.getUTCFullYear(),
            yy: pad(date.getUTCFullYear() % 100, 2),
            m: date.getUTCMonth() + 1,
            mm: pad(date.getUTCMonth() + 1, 2),
            d: date.getUTCDate(),
            dd: pad(date.getUTCDate(), 2),
            h: hasAmPm ? hour12 : hour24,
            hh: pad(hasAmPm ? hour12 : hour24, 2),
            s: date.getUTCSeconds(),
            ss: pad(date.getUTCSeconds(), 2)
        };
        var tokens = text.match(/yyyy|yy|mm|m|dd|d|hh|h|ss|s|am\/pm|./gi) || [];
        var output = [];
        function findNearbyDateToken(index, step) {
            for (var i = index + step; i >= 0 && i < tokens.length; i += step) {
                var lower = tokens[i].toLowerCase();
                if (/^(yyyy|yy|mm|m|dd|d|hh|h|ss|s|am\/pm)$/.test(lower)) {
                    return lower;
                }
            }
            return "";
        }
        for (var i = 0; i < tokens.length; i++) {
            var token = tokens[i];
            var lower = token.toLowerCase();
            if (lower === "am/pm") {
                output.push(hour24 < 12 ? "AM" : "PM");
            } else if (lower === "m" || lower === "mm") {
                var prev = findNearbyDateToken(i, -1);
                var next = findNearbyDateToken(i, 1);
                var isMinute = prev === "h" || prev === "hh" || next === "s" || next === "ss";
                if (isMinute) {
                    var minute = date.getUTCMinutes();
                    output.push(lower === "mm" ? pad(minute, 2) : minute);
                } else {
                    output.push(values[lower]);
                }
            } else if (Object.prototype.hasOwnProperty.call(values, lower)) {
                output.push(values[lower]);
            } else {
                output.push(token);
            }
        }
        return output.join("");
    }

    function normalizeCell(cell) {
        if (!cell || !cell.v || !cell.v.ct) {
            return;
        }
        var value = cell.v.v;
        var format = cell.v.ct.fa || (cell.v.ct.t === "d" ? DEFAULT_DATE_FORMAT : "");
        if (value === null || value === undefined || value === "" || !isDateFormat(format)) {
            return;
        }
        var date = excelSerialToDate(value);
        if (!date) {
            return;
        }
        var display = formatDate(date, format);
        if (display) {
            cell.v.m = display;
            cell.v.ct.t = "d";
            cell.v.ct.fa = format;
        }
    }

    function normalizeWorkbook(exportJson) {
        if (!exportJson || !exportJson.sheets) {
            return;
        }
        for (var i = 0; i < exportJson.sheets.length; i++) {
            var cells = exportJson.sheets[i].celldata || [];
            for (var j = 0; j < cells.length; j++) {
                normalizeCell(cells[j]);
            }
        }
    }

    function getDispImgId(cell) {
        if (!cell || !cell.v) {
            return null;
        }
        var texts = [cell.v.f, cell.v.m, cell.v.v];
        for (var i = 0; i < texts.length; i++) {
            var text = texts[i];
            if (typeof text !== "string") {
                continue;
            }
            var match = text.match(DISPIMG_REG);
            if (match) {
                return match[1];
            }
        }
        return null;
    }

    function hasDispImg(exportJson) {
        var sheets = exportJson && exportJson.sheets ? exportJson.sheets : [];
        for (var i = 0; i < sheets.length; i++) {
            var cells = sheets[i].celldata || [];
            for (var j = 0; j < cells.length; j++) {
                if (getDispImgId(cells[j])) {
                    return true;
                }
            }
        }
        return false;
    }

    function getXml(zip, names) {
        for (var i = 0; i < names.length; i++) {
            var file = zip.file(names[i]);
            if (file) {
                return file.async("string");
            }
        }
        return Promise.resolve("");
    }

    function parseXml(text) {
        if (!text) {
            return null;
        }
        var xml = new DOMParser().parseFromString(text, "application/xml");
        if (xml.getElementsByTagName("parsererror").length) {
            throw new Error("invalid xlsx xml");
        }
        return xml;
    }

    function getAttrBySuffix(node, suffix) {
        if (!node || !node.attributes) {
            return "";
        }
        for (var i = 0; i < node.attributes.length; i++) {
            var attr = node.attributes[i];
            if (attr.name === suffix || attr.name.slice(-suffix.length - 1) === ":" + suffix) {
                return attr.value;
            }
        }
        return "";
    }

    function parseCellImageIds(xmlText) {
        var xml = parseXml(xmlText);
        var result = {};
        if (!xml) {
            return result;
        }
        var cellImages = xml.getElementsByTagName("*");
        for (var i = 0; i < cellImages.length; i++) {
            var node = cellImages[i];
            if (node.localName !== "cellImage") {
                continue;
            }
            var name = "";
            var embed = "";
            var descendants = node.getElementsByTagName("*");
            for (var j = 0; j < descendants.length; j++) {
                name = name || getAttrBySuffix(descendants[j], "name");
                embed = embed || getAttrBySuffix(descendants[j], "embed");
                if (name && embed) {
                    break;
                }
            }
            if (name && embed) {
                result[name] = embed;
            }
        }
        return result;
    }

    function parseRelationships(xmlText) {
        var xml = parseXml(xmlText);
        var result = {};
        if (!xml) {
            return result;
        }
        var relationships = xml.getElementsByTagName("*");
        for (var i = 0; i < relationships.length; i++) {
            var node = relationships[i];
            if (node.localName !== "Relationship") {
                continue;
            }
            var id = node.getAttribute("Id");
            var target = node.getAttribute("Target");
            if (id && target) {
                result[id] = target;
            }
        }
        return result;
    }

    function normalizeImagePath(target) {
        if (!target) {
            return "";
        }
        var path = target.replace(/\\/g, "/");
        path = path.replace(/^\/+/, "");
        if (path.indexOf("../media/") === 0) {
            return "xl/" + path.substring(3);
        }
        if (path.indexOf("media/") === 0) {
            return "xl/" + path;
        }
        if (path.indexOf("xl/media/") === 0) {
            return path;
        }
        return path;
    }

    function resolvePartPath(basePath, target) {
        if (!target) {
            return "";
        }
        var normalizedTarget = target.replace(/\\/g, "/");
        if (normalizedTarget.charAt(0) === "/") {
            return normalizedTarget.replace(/^\/+/, "");
        }
        var parts = basePath.replace(/\\/g, "/").split("/");
        parts.pop();
        var targetParts = normalizedTarget.split("/");
        for (var i = 0; i < targetParts.length; i++) {
            var part = targetParts[i];
            if (!part || part === ".") {
                continue;
            }
            if (part === "..") {
                parts.pop();
            } else {
                parts.push(part);
            }
        }
        return parts.join("/");
    }

    function getRelationshipsPath(partPath) {
        var slashIndex = partPath.lastIndexOf("/");
        var folder = slashIndex > -1 ? partPath.substring(0, slashIndex + 1) : "";
        var fileName = slashIndex > -1 ? partPath.substring(slashIndex + 1) : partPath;
        return folder + "_rels/" + fileName + ".rels";
    }

    function getNodesByLocalName(root, localName) {
        var result = [];
        if (!root) {
            return result;
        }
        var nodes = root.getElementsByTagName("*");
        for (var i = 0; i < nodes.length; i++) {
            if (nodes[i].localName === localName) {
                result.push(nodes[i]);
            }
        }
        return result;
    }

    function getDirectChild(node, localName) {
        if (!node) {
            return null;
        }
        for (var i = 0; i < node.childNodes.length; i++) {
            var child = node.childNodes[i];
            if (child.nodeType === 1 && child.localName === localName) {
                return child;
            }
        }
        return null;
    }

    function getChildNumber(node, localName) {
        var child = getDirectChild(node, localName);
        return child ? Number(child.textContent || 0) : 0;
    }

    function parseMarker(node) {
        if (!node) {
            return null;
        }
        return {
            col: getChildNumber(node, "col"),
            row: getChildNumber(node, "row"),
            colOff: getChildNumber(node, "colOff"),
            rowOff: getChildNumber(node, "rowOff")
        };
    }

    function parseDrawingAnchors(xmlText) {
        var xml = parseXml(xmlText);
        var result = [];
        if (!xml || !xml.documentElement) {
            return result;
        }
        for (var i = 0; i < xml.documentElement.childNodes.length; i++) {
            var anchorNode = xml.documentElement.childNodes[i];
            // LuckyExcel already handles twoCellAnchor; only supplement its missing oneCellAnchor support.
            if (anchorNode.nodeType !== 1 || anchorNode.localName !== "oneCellAnchor") {
                continue;
            }
            var blips = getNodesByLocalName(anchorNode, "blip");
            var relationId = blips.length ? getAttrBySuffix(blips[0], "embed") : "";
            var from = parseMarker(getDirectChild(anchorNode, "from"));
            if (!relationId || !from) {
                continue;
            }
            var ext = getDirectChild(anchorNode, "ext");
            result.push({
                relationId: relationId,
                anchorType: anchorNode.localName,
                editAs: anchorNode.getAttribute("editAs") || "",
                from: from,
                width: ext ? Number(ext.getAttribute("cx") || 0) / EMU_PER_PIXEL : 0,
                height: ext ? Number(ext.getAttribute("cy") || 0) / EMU_PER_PIXEL : 0
            });
        }
        return result;
    }

    function parseWorkbookSheetParts(workbookXmlText, relationshipsXmlText) {
        var xml = parseXml(workbookXmlText);
        var relationships = parseRelationships(relationshipsXmlText);
        var result = [];
        var sheets = getNodesByLocalName(xml, "sheet");
        for (var i = 0; i < sheets.length; i++) {
            var relationId = getAttrBySuffix(sheets[i], "id");
            var target = relationships[relationId];
            if (target) {
                result.push({
                    index: i,
                    path: resolvePartPath("xl/workbook.xml", target)
                });
            }
        }
        return result;
    }

    function loadDrawingImages(zip) {
        var imagePromisesByPath = {};
        function loadImage(imagePath) {
            if (!imagePromisesByPath[imagePath]) {
                imagePromisesByPath[imagePath] = buildDataUrl(zip, imagePath);
            }
            return imagePromisesByPath[imagePath];
        }
        return Promise.all([
            getXml(zip, ["xl/workbook.xml"]),
            getXml(zip, ["xl/_rels/workbook.xml.rels"])
        ]).then(function (xmls) {
            var sheetParts = parseWorkbookSheetParts(xmls[0], xmls[1]);
            var sheetPromises = [];
            var drawings = [];
            for (var i = 0; i < sheetParts.length; i++) {
                (function (sheetPart) {
                    sheetPromises.push(Promise.all([
                        getXml(zip, [sheetPart.path]),
                        getXml(zip, [getRelationshipsPath(sheetPart.path)])
                    ]).then(function (sheetXmls) {
                        var worksheetXml = parseXml(sheetXmls[0]);
                        var worksheetRelationships = parseRelationships(sheetXmls[1]);
                        var drawingNodes = getNodesByLocalName(worksheetXml, "drawing");
                        var drawingPromises = [];
                        for (var j = 0; j < drawingNodes.length; j++) {
                            var relationId = getAttrBySuffix(drawingNodes[j], "id");
                            var drawingTarget = worksheetRelationships[relationId];
                            if (!drawingTarget) {
                                continue;
                            }
                            (function (drawingPath) {
                                drawingPromises.push(Promise.all([
                                    getXml(zip, [drawingPath]),
                                    getXml(zip, [getRelationshipsPath(drawingPath)])
                                ]).then(function (drawingXmls) {
                                    var anchors = parseDrawingAnchors(drawingXmls[0]);
                                    var drawingRelationships = parseRelationships(drawingXmls[1]);
                                    var imagePromises = [];
                                    for (var k = 0; k < anchors.length; k++) {
                                        (function (anchor) {
                                            var imageTarget = drawingRelationships[anchor.relationId];
                                            var imagePath = resolvePartPath(drawingPath, imageTarget);
                                            imagePromises.push(loadImage(imagePath).then(function (src) {
                                                if (src) {
                                                    anchor.src = src;
                                                    anchor.sheetIndex = sheetPart.index;
                                                    drawings.push(anchor);
                                                }
                                            }));
                                        })(anchors[k]);
                                    }
                                    return Promise.all(imagePromises);
                                }));
                            })(resolvePartPath(sheetPart.path, drawingTarget));
                        }
                        return Promise.all(drawingPromises);
                    }));
                })(sheetParts[i]);
            }
            return Promise.all(sheetPromises).then(function () {
                return drawings;
            });
        });
    }

    function getMimeType(path) {
        var lower = path.toLowerCase();
        if (lower.lastIndexOf(".jpg") === lower.length - 4 || lower.lastIndexOf(".jpeg") === lower.length - 5) {
            return "image/jpeg";
        }
        if (lower.lastIndexOf(".gif") === lower.length - 4) {
            return "image/gif";
        }
        if (lower.lastIndexOf(".bmp") === lower.length - 4) {
            return "image/bmp";
        }
        if (lower.lastIndexOf(".webp") === lower.length - 5) {
            return "image/webp";
        }
        return "image/png";
    }

    function buildDataUrl(zip, path) {
        var normalized = normalizeImagePath(path);
        var file = zip.file(normalized);
        if (!file) {
            file = zip.file(normalized.replace(/^xl\//, ""));
        }
        if (!file) {
            return Promise.resolve("");
        }
        return file.async("base64").then(function (base64) {
            return "data:" + getMimeType(normalized) + ";base64," + base64;
        });
    }

    function loadWorkbookImages(fileUrl, includeWpsCellImages) {
        if (!window.JSZip || !fileUrl) {
            return Promise.resolve({ cellImages: {}, drawings: [] });
        }
        return fetch(fileUrl, { credentials: "same-origin" })
            .then(function (response) {
                if (!response.ok) {
                    throw new Error("load xlsx failed: " + response.status);
                }
                return response.arrayBuffer();
            })
            .then(function (buffer) {
                return window.JSZip.loadAsync(buffer);
            })
            .then(function (zip) {
                var cellImagePromise = includeWpsCellImages ? Promise.all([
                    getXml(zip, ["xl/cellimages.xml", "xl/cellImages.xml"]),
                    getXml(zip, ["xl/_rels/cellimages.xml.rels", "xl/_rels/cellImages.xml.rels"])
                ]).then(function (xmls) {
                    var nameToRid = parseCellImageIds(xmls[0]);
                    var ridToPath = parseRelationships(xmls[1]);
                    var imagePromises = [];
                    var images = {};
                    for (var name in nameToRid) {
                        if (!Object.prototype.hasOwnProperty.call(nameToRid, name)) {
                            continue;
                        }
                        (function (imageName) {
                            var path = ridToPath[nameToRid[imageName]];
                            imagePromises.push(buildDataUrl(zip, path).then(function (src) {
                                if (src) {
                                    images[imageName] = src;
                                }
                            }));
                        })(name);
                    }
                    return Promise.all(imagePromises).then(function () {
                        return images;
                    });
                }) : Promise.resolve({});
                return Promise.all([cellImagePromise, loadDrawingImages(zip)]).then(function (images) {
                    return {
                        cellImages: images[0],
                        drawings: images[1]
                    };
                });
            })["catch"](function (error) {
                console.warn("解析Excel图片失败", error);
                throw error;
            });
    }

    function getColumnWidth(sheet, col) {
        var config = sheet.config || {};
        if (config.colhidden && config.colhidden[col] !== undefined) {
            return 0;
        }
        var columnlen = config.columnlen || {};
        return Number(columnlen[col] || sheet.defaultColWidth || 73);
    }

    function getRowHeight(sheet, row) {
        var config = sheet.config || {};
        if (config.rowhidden && config.rowhidden[row] !== undefined) {
            return 0;
        }
        var rowlen = config.rowlen || {};
        return Number(rowlen[row] || sheet.defaultRowHeight || 19);
    }

    function getCellRect(sheet, row, col) {
        var left = 0;
        var top = 0;
        for (var c = 0; c < col; c++) {
            var columnWidth = getColumnWidth(sheet, c);
            left += columnWidth > 0 ? columnWidth + 1 : 0;
        }
        for (var r = 0; r < row; r++) {
            var rowHeight = getRowHeight(sheet, r);
            top += rowHeight > 0 ? rowHeight + 1 : 0;
        }
        return {
            left: left,
            top: top,
            width: getColumnWidth(sheet, col),
            height: getRowHeight(sheet, row)
        };
    }

    function getMarkerPoint(sheet, marker) {
        var rect = getCellRect(sheet, marker.row, marker.col);
        return {
            left: rect.left + marker.colOff / EMU_PER_PIXEL,
            top: rect.top + marker.rowOff / EMU_PER_PIXEL
        };
    }

    function createImageConfig(src, rect, type) {
        return {
            type: String(type),
            src: src,
            originWidth: rect.width,
            originHeight: rect.height,
            "default": {
                left: rect.left,
                top: rect.top,
                width: rect.width,
                height: rect.height
            },
            crop: {
                width: rect.width,
                height: rect.height,
                offsetLeft: 0,
                offsetTop: 0
            },
            isFixedPos: false,
            fixedLeft: 0,
            fixedTop: 0,
            border: {
                width: 0,
                radius: 0,
                style: "none",
                color: "#000"
            }
        };
    }

    function getDrawingRect(sheet, drawing) {
        var start = getMarkerPoint(sheet, drawing.from);
        if (!(drawing.width > 0) || !(drawing.height > 0)) {
            return null;
        }
        return {
            left: start.left,
            top: start.top,
            width: drawing.width,
            height: drawing.height
        };
    }

    function getDrawingImageType(drawing) {
        if (drawing.editAs === "absolute") {
            return "3";
        }
        return "2";
    }

    function addDrawingImages(exportJson, drawings) {
        var sheets = exportJson && exportJson.sheets ? exportJson.sheets : [];
        for (var i = 0; i < drawings.length; i++) {
            var drawing = drawings[i];
            var sheet = sheets[drawing.sheetIndex];
            if (!sheet) {
                continue;
            }
            var rect = getDrawingRect(sheet, drawing);
            if (!rect) {
                continue;
            }
            sheet.images = sheet.images || {};
            var imageKey = "ooxml_drawing_image_" + drawing.sheetIndex + "_" + i;
            if (!sheet.images[imageKey]) {
                sheet.images[imageKey] = createImageConfig(drawing.src, rect, getDrawingImageType(drawing));
            }
        }
    }

    function addWpsCellImages(exportJson, imageMap) {
        var sheets = exportJson && exportJson.sheets ? exportJson.sheets : [];
        for (var i = 0; i < sheets.length; i++) {
            var sheet = sheets[i];
            var cells = sheet.celldata || [];
            sheet.images = sheet.images || {};
            for (var j = 0; j < cells.length; j++) {
                var cell = cells[j];
                var imageId = getDispImgId(cell);
                var src = imageId ? imageMap[imageId] : "";
                if (!src) {
                    continue;
                }
                var rect = getCellRect(sheet, Number(cell.r || 0), Number(cell.c || 0));
                var imageKey = "wps_cell_image_" + imageId;
                sheet.images[imageKey] = createImageConfig(src, rect, "3");
                if (cell.v) {
                    delete cell.v.f;
                    cell.v.v = "";
                    cell.v.m = "";
                }
            }
        }
    }

    function enhanceWorkbook(exportJson, fileUrl) {
        normalizeWorkbook(exportJson);
        var includeWpsCellImages = hasDispImg(exportJson);
        return loadWorkbookImages(fileUrl, includeWpsCellImages).then(function (images) {
            var imageMap = images.cellImages;
            var hasImage = false;
            for (var imageId in imageMap) {
                if (Object.prototype.hasOwnProperty.call(imageMap, imageId)) {
                    hasImage = true;
                    break;
                }
            }
            if (includeWpsCellImages && !hasImage) {
                console.warn("未找到WPS单元格图片资源");
            }
            addWpsCellImages(exportJson, imageMap);
            addDrawingImages(exportJson, images.drawings);
            return exportJson;
        });
    }

    function getImageNode(target) {
        while (target && target !== document.body) {
            if (target.classList && target.classList.contains("luckysheet-modal-dialog-image")) {
                return target.querySelector("img");
            }
            target = target.parentNode;
        }
        return null;
    }

    function ensureImageViewer() {
        var viewer = document.getElementById("kk-luckysheet-image-viewer");
        if (viewer) {
            return viewer;
        }
        viewer = document.createElement("div");
        viewer.id = "kk-luckysheet-image-viewer";
        viewer.style.cssText = "display:none;position:fixed;z-index:10000000;left:0;top:0;right:0;bottom:0;background:rgba(0,0,0,.78);align-items:center;justify-content:center;padding:24px;box-sizing:border-box;";
        viewer.innerHTML = "<img alt=\"\" style=\"max-width:96vw;max-height:96vh;object-fit:contain;background:#fff;box-shadow:0 8px 30px rgba(0,0,0,.35);\">";
        viewer.onclick = function () {
            if (Date.now() - (viewer.__kkOpenedAt || 0) < 300) {
                return;
            }
            viewer.style.display = "none";
        };
        document.addEventListener("keydown", function (event) {
            if (event.key === "Escape") {
                viewer.style.display = "none";
            }
        });
        document.body.appendChild(viewer);
        return viewer;
    }

    function openImageViewer(src, event) {
        if (event) {
            event.preventDefault();
            event.stopPropagation();
        }
        var viewer = ensureImageViewer();
        viewer.querySelector("img").src = src;
        viewer.__kkOpenedAt = Date.now();
        viewer.style.display = "flex";
    }

    function containsPoint(rect, x, y) {
        return rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    }

    function afterCreate() {
        if (document.__kkLuckysheetImageViewerBound) {
            return;
        }
        document.__kkLuckysheetImageViewerBound = true;
        document.addEventListener("mousedown", function (event) {
            var image = getImageNode(event.target);
            if (image && image.src) {
                var now = Date.now();
                if (document.__kkLuckysheetSelectedImageSrc === image.src &&
                    now - (document.__kkLuckysheetImageClickTime || 0) < 1200) {
                    var currentSrc = image.src;
                    setTimeout(function () {
                        openImageViewer(currentSrc);
                    }, 0);
                    document.__kkLuckysheetImageClickTime = 0;
                    return;
                }
                document.__kkLuckysheetSelectedImageSrc = image.src;
                document.__kkLuckysheetSelectedImageRect = image.getBoundingClientRect();
                document.__kkLuckysheetImageClickTime = now;
                return;
            }
            var clickTime = document.__kkLuckysheetImageClickTime || 0;
            var imageRect = document.__kkLuckysheetSelectedImageRect;
            if (document.__kkLuckysheetSelectedImageSrc && Date.now() - clickTime < 1200 &&
                containsPoint(imageRect, event.clientX, event.clientY)) {
                var selectedSrc = document.__kkLuckysheetSelectedImageSrc;
                setTimeout(function () {
                    openImageViewer(selectedSrc);
                }, 0);
                document.__kkLuckysheetImageClickTime = 0;
            }
        }, true);
        document.addEventListener("dblclick", function (event) {
            var image = getImageNode(event.target);
            var src = image && image.src ? image.src : "";
            if (!src && containsPoint(document.__kkLuckysheetSelectedImageRect, event.clientX, event.clientY)) {
                src = document.__kkLuckysheetSelectedImageSrc;
            }
            if (!src) {
                return;
            }
            openImageViewer(src, event);
        }, true);
    }

    window.kkLuckysheetEnhance = {
        enhanceWorkbook: enhanceWorkbook,
        normalizeWorkbook: normalizeWorkbook,
        afterCreate: afterCreate
    };
})(window, document);
