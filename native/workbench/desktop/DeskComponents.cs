using System;
using System.Collections.Generic;
using System.Linq;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;

namespace Inta.Desktop
{
    internal sealed partial class Workspace
    {
        private static TextBlock DeskText(string label, string color, double size, bool emphasis)
        {
            var block = new TextBlock { Text = label, FontSize = size, TextWrapping = TextWrapping.Wrap,
                Margin = new Thickness(0, 0, 0, 5), FontWeight = emphasis ? FontWeights.SemiBold : FontWeights.Normal };
            block.SetResourceReference(TextBlock.ForegroundProperty, color);
            return block;
        }

        private static Border DeskCard(UIElement body)
        {
            var card = new Border { Child = body, BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(8),
                Margin = new Thickness(0, 0, 7, 7) };
            card.SetResourceReference(Border.BackgroundProperty, "Surface");
            card.SetResourceReference(Border.BorderBrushProperty, "Border");
            return card;
        }

        private static void DeskControl(Panel panel, string label, Control input)
        {
            var group = new StackPanel { Margin = new Thickness(0, 0, 9, 6) };
            group.Children.Add(DeskText(label, "Muted", 12, true));
            group.Children.Add(input);
            panel.Children.Add(group);
        }

        private static ComboBox DeskSelector(Panel panel, string label, IEnumerable<string> options, int index)
        {
            var field = new ComboBox { ItemsSource = options.ToArray(), SelectedIndex = Math.Max(0,index), MinWidth = 106,
                Padding = new Thickness(3) };
            field.SetResourceReference(FrameworkElement.StyleProperty, "DeskSelector");
            AutomationProperties.SetName(field, label);
            DeskControl(panel, label, field);
            return field;
        }
    }
}
