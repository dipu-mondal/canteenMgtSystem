from PIL import Image, ImageDraw, ImageFont
import os

# Create three modal screenshots

def draw_modal(title_text, body_icon, body_text, icon_color, bg_color):
    """Draw a modal screenshot"""
    width, height = 400, 600
    img = Image.new('RGB', (width, height), color=(245, 245, 245))
    draw = ImageDraw.Draw(img)
    
    # Draw modal card background
    card_x, card_y = 25, 125
    card_w, card_h = 350, 350
    draw.rectangle([card_x, card_y, card_x + card_w, card_y + card_h], fill=(255, 255, 255), outline=(220, 220, 220), width=2)
    
    # Header background
    draw.rectangle([card_x, card_y, card_x + card_w, card_y + 100], fill=(255, 255, 255))
    draw.line([(card_x, card_y + 100), (card_x + card_w, card_y + 100)], fill=(224, 224, 224), width=1)
    
    # Logo circle
    logo_x, logo_y = width // 2 - 25, card_y + 15
    draw.ellipse([logo_x, logo_y, logo_x + 50, logo_y + 50], fill=(22, 134, 106))
    draw.text((logo_x + 10, logo_y + 5), "🍽️", fill=(255, 255, 255))
    
    # Title
    draw.text((width // 2 - 60, logo_y + 55), "Canteen System", fill=(51, 51, 51))
    draw.text((width // 2 - 95, logo_y + 70), "Your canteen management solution", fill=(153, 153, 153))
    
    # Body
    body_start = card_y + 120
    
    if body_icon == "spinner":
        draw.text((width // 2 - 15, body_start + 30), "⟳", fill=(22, 134, 106))
    elif body_icon == "check":
        draw.text((width // 2 - 20, body_start + 20), "✓", fill=(22, 134, 106))
    elif body_icon == "warning":
        draw.text((width // 2 - 20, body_start + 20), "⚠", fill=(179, 64, 63))
    
    # Text
    draw.text((width // 2 - 100, body_start + 100), body_text, fill=(102, 102, 102))
    
    if body_icon != "spinner":
        draw.rectangle([width // 2 - 50, body_start + 150, width // 2 + 50, body_start + 180], fill=(22, 134, 106))
        draw.text((width // 2 - 30, body_start + 160), "Sign In", fill=(255, 255, 255))
    
    return img

# Create three images
img1 = draw_modal("PENDING MODAL", "spinner", "Processing your data.", (22, 134, 106), (245, 245, 245))
img2 = draw_modal("SUCCESS MODAL", "check", "Your canteen creation\nsuccessful.", (22, 134, 106), (245, 245, 245))
img3 = draw_modal("FAILURE MODAL", "warning", "Canteen creation failed.\nLogin ID already taken.", (179, 64, 63), (245, 245, 245))

# Save images
img1.save('modal-pending.png')
img2.save('modal-success.png')
img3.save('modal-failure.png')

print("✓ modal-pending.png created")
print("✓ modal-success.png created")
print("✓ modal-failure.png created")
