import math
import struct
import zlib
import os

def make_png(width, height, get_pixel):
    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    header = b'\x89PNG\r\n\x1a\n'
    ihdr = chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0))
    raw = bytearray()
    for y in range(height):
        raw.append(0)  # filter type 0
        for x in range(width):
            raw.extend(get_pixel(x, y, width, height))
    idat = chunk(b'IDAT', zlib.compress(bytes(raw), 9))
    iend = chunk(b'IEND', b'')
    return header + ihdr + idat + iend

def clamp(val, low=0, high=255):
    return max(low, min(high, int(round(val))))

def blend_over(src_r, src_g, src_b, src_a, dst_r, dst_g, dst_b, dst_a):
    sa = src_a / 255.0
    da = (dst_a / 255.0) * (1.0 - sa)
    out_a = sa + da
    if out_a == 0:
        return (0, 0, 0, 0)
    out_r = (src_r * sa + dst_r * da) / out_a
    out_g = (src_g * sa + dst_g * da) / out_a
    out_b = (src_b * sa + dst_b * da) / out_a
    return (clamp(out_r), clamp(out_g), clamp(out_b), clamp(out_a * 255))

def render_icon(size, is_maskable=False):
    scale = size / 512.0
    
    # Pre-render into buffer
    pixels = []
    
    # Geometry scaled to size
    cx, cy = size / 2.0, size / 2.0
    
    def pixel_shader(x, y, w, h):
        # 1. Background
        # Vertical gradient from vibrant blue to deeper blue
        t_y = y / float(h)
        bg_r = 30 * (1 - t_y) + 15 * t_y
        bg_g = 136 * (1 - t_y) + 90 * t_y
        bg_b = 229 * (1 - t_y) + 185 * t_y
        bg_a = 255
        
        # Rounded corners for non-maskable
        if not is_maskable:
            corner_r = 90 * scale
            # Check distance to corner
            dx = max(0.0, abs(x - cx) - (cx - corner_r))
            dy = max(0.0, abs(y - cy) - (cy - corner_r))
            dist = math.sqrt(dx * dx + dy * dy)
            if dist > corner_r:
                edge = dist - corner_r
                if edge >= 1.5:
                    return (0, 0, 0, 0)
                else:
                    bg_a = clamp(255 * (1.0 - edge / 1.5))
        
        r, g, b, a = bg_r, bg_g, bg_b, bg_a
        
        # Coordinates relative to center normalized by scale
        nx = (x - cx) / scale
        ny = (y - cy) / scale
        
        # 2. Window Frame
        # Outer window: 240x240, centered at (0, 10)
        win_w, win_h = 240.0, 240.0
        win_cx, win_cy = 0.0, 10.0
        frame_thick = 16.0
        divider_thick = 12.0
        corner_radius = 24.0
        
        # SDF for rounded window frame
        wx = abs(nx - win_cx) - (win_w / 2.0 - corner_radius)
        wy = abs(ny - win_cy) - (win_h / 2.0 - corner_radius)
        w_dist = math.sqrt(max(0.0, wx)**2 + max(0.0, wy)**2) + min(0.0, max(wx, wy)) - corner_radius
        
        # Outer frame shadow
        if w_dist > 0 and w_dist < 12.0:
            shadow_a = (1.0 - w_dist / 12.0) * 0.3 * (a / 255.0)
            r, g, b, a = blend_over(0, 30, 80, shadow_a * 255, r, g, b, a)
        
        if w_dist <= 0:
            # Inside outer window bounds
            # Check 4 glass panes
            # Pane dimensions:
            pane_w = (win_w - 2 * frame_thick - divider_thick) / 2.0
            pane_h = (win_h - 2 * frame_thick - divider_thick) / 2.0
            
            # Pane centers:
            # Left pane center: win_cx - divider_thick/2 - pane_w/2
            # Right pane center: win_cx + divider_thick/2 + pane_w/2
            pane_cx_l = win_cx - (divider_thick + pane_w) / 2.0
            pane_cx_r = win_cx + (divider_thick + pane_w) / 2.0
            pane_cy_t = win_cy - (divider_thick + pane_h) / 2.0
            pane_cy_b = win_cy + (divider_thick + pane_h) / 2.0
            
            # Determine if point is in a pane
            in_pane = False
            for pcx, pcy in [(pane_cx_l, pane_cy_t), (pane_cx_r, pane_cy_t), 
                             (pane_cx_l, pane_cy_b), (pane_cx_r, pane_cy_b)]:
                px_dist = abs(nx - pcx) - (pane_w / 2.0 - 8.0)
                py_dist = abs(ny - pcy) - (pane_h / 2.0 - 8.0)
                p_dist = math.sqrt(max(0.0, px_dist)**2 + max(0.0, py_dist)**2) + min(0.0, max(px_dist, py_dist)) - 8.0
                if p_dist <= 0:
                    in_pane = True
                    break
            
            if in_pane:
                # Glass color: cyan-tinted light blue with gloss shine
                # Reflection diagonal: line nx + ny = const
                diag = (nx + ny)
                is_reflection = (-60 < diag < -10) or (40 < diag < 70)
                if is_reflection:
                    gr, gg, gb = 230, 247, 255
                else:
                    gr, gg, gb = 179, 229, 252
                
                # Smooth antialias near window inner edges
                r, g, b, a = blend_over(gr, gg, gb, 255, r, g, b, a)
            else:
                # Window Frame (Solid Crisp White)
                edge_fade = min(1.0, max(0.0, -w_dist))
                fr_r, fr_g, fr_b = 255, 255, 255
                r, g, b, a = blend_over(fr_r, fr_g, fr_b, edge_fade * 255, r, g, b, a)
        
        # 3. Squeegee
        # Blade angled across top right to bottom center
        # Center of squeegee head: (40, -40), angle: 35 degrees
        rad = math.radians(35)
        cos_a = math.cos(rad)
        sin_a = math.sin(rad)
        
        # Transform (nx, ny) relative to squeegee center (60, -25)
        sq_cx, sq_cy = 50.0, -20.0
        sx = cos_a * (nx - sq_cx) + sin_a * (ny - sq_cy)
        sy = -sin_a * (nx - sq_cx) + cos_a * (ny - sq_cy)
        
        # Squeegee blade (along sx: [-85, 85], sy: [-10, 10])
        blade_len = 80.0
        blade_w = 9.0
        if abs(sx) <= blade_len and abs(sy) <= blade_w:
            # Handle mount and rubber blade
            if sy > 3.0:
                # Rubber blade edge (cyan/teal accent #00e5ff)
                r, g, b, a = blend_over(0, 229, 255, 255, r, g, b, a)
            else:
                # Squeegee metallic/gold frame (#ffd54f or #ffffff)
                r, g, b, a = blend_over(255, 213, 79, 255, r, g, b, a)
        
        # Squeegee handle (perpendicular down from blade center: sx in [-7, 7], sy in [-75, -10])
        if abs(sx) <= 7.0 and -75.0 <= sy <= -10.0:
            # Handle color: sleek dark blue/slate #37474f or bright contrast
            r, g, b, a = blend_over(255, 245, 157, 255, r, g, b, a)
        # Handle grip knob
        if math.sqrt(sx**2 + (sy + 75.0)**2) <= 10.0:
            r, g, b, a = blend_over(255, 213, 79, 255, r, g, b, a)
            
        # 4. Sparkles / Stars
        # Star 1: Large sparkle at (115, -105)
        # Star 2: Medium sparkle at (-105, 85)
        # Star 3: Small sparkle at (-90, -95)
        sparkles = [
            (115.0, -105.0, 36.0),
            (-105.0, 85.0, 26.0),
            (-90.0, -95.0, 18.0)
        ]
        for sp_x, sp_y, sp_size in sparkles:
            dx = abs(nx - sp_x)
            dy = abs(ny - sp_y)
            # 4-point star curve: x^0.5 + y^0.5 <= radius^0.5
            # Or parametric diamond with pinched waist
            norm_d = (dx / sp_size) ** 0.5 + (dy / sp_size) ** 0.5
            if norm_d <= 1.0:
                intensity = (1.0 - norm_d) ** 1.5
                sp_r = clamp(255)
                sp_g = clamp(255)
                sp_b = clamp(255)
                sp_a = clamp(intensity * 255)
                r, g, b, a = blend_over(sp_r, sp_g, sp_b, sp_a, r, g, b, a)
            # Center bright dot
            dot_dist = math.sqrt(dx * dx + dy * dy)
            if dot_dist <= sp_size * 0.2:
                r, g, b, a = blend_over(255, 255, 255, 255, r, g, b, a)
        
        return (clamp(r), clamp(g), clamp(b), clamp(a))

    return make_png(size, size, pixel_shader)

os.makedirs('public', exist_ok=True)

print("Generating icon-192.png...")
with open('public/icon-192.png', 'wb') as f:
    f.write(render_icon(192, is_maskable=False))

print("Generating icon-512.png...")
with open('public/icon-512.png', 'wb') as f:
    f.write(render_icon(512, is_maskable=False))

print("Generating icon-maskable-512.png...")
with open('public/icon-maskable-512.png', 'wb') as f:
    f.write(render_icon(512, is_maskable=True))

print("Generating apple-touch-icon.png...")
with open('public/apple-touch-icon.png', 'wb') as f:
    f.write(render_icon(180, is_maskable=False))

print("Done generating icons!")
